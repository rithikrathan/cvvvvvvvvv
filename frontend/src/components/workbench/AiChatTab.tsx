import {
  AlertTriangle,
  ArrowUp,
  Briefcase,
  Check,
  ChevronDown,
  Copy,
  Eye,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import {
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api } from '../../api/client';
import {
  DEFAULT_USER_SETTINGS,
  useCvStore,
  type ChatDiffSection,
  type ChatMessage,
} from '../../store/useCvStore';
import type { AiEditRequest } from '../../types/AiEditRequest';
import type { AiEditResponse } from '../../types/AiEditResponse';
import type { CachedGithubRepo } from '../../types/CachedGithubRepo';
import type { GithubSourceGroup } from '../../types/GithubSourceGroup';
import { useBackHandler } from '../../utils/backStack';
import { diffLines, flattenSection, layoutChips } from '../../utils/chatDiff';
import {
  buildAiEditRequest,
  buildMentionTargets,
  findMentionQuery,
  fuzzyMatch,
  parseMentions,
  removeMentionToken,
  slugMention,
  type MentionTarget,
} from '../../utils/mentions';
import { EmptyAiArtwork } from '../ui/EmptyGraphics';
import { MarkdownContent } from '../ui/MarkdownContent';

const SUGGESTIONS = [
  'Fit 1 page',
  'Tailor to JD',
  '2-col skills',
  'Add to vault',
  'How do page breaks work?',
];

const MENTION_SPLIT_RE = /(@(?:all|jd|extras|section:[^\s@]+|repo:[^\s@]+|vault:[^\s@]+))/g;

type ExtendedSettings = typeof DEFAULT_USER_SETTINGS & {
  githubSources?: GithubSourceGroup[];
  maxTokens?: number;
  temperature?: number;
  reasoningEnabled?: boolean;
};

type ExtendedChatMessage = ChatMessage & {
  replyMode?: 'edit' | 'help' | 'vault';
};

type ChatMentionTarget = Omit<MentionTarget, 'kind'> & {
  kind: MentionTarget['kind'] | 'group';
};

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function groupMentionToken(label: string): string {
  return `@${slugMention(label)}`;
}

function extractGroupMentions(
  text: string,
  sources: GithubSourceGroup[],
  repos: CachedGithubRepo[]
): { tokens: string[]; repoIds: string[]; hasGroup: boolean } {
  if (!text || sources.length === 0) {
    return { tokens: [], repoIds: [], hasGroup: false };
  }
  const tokens: string[] = [];
  const repoIds: string[] = [];
  let hasGroup = false;

  for (const src of sources) {
    const slug = slugMention(src.label);
    if (!slug) continue;
    const token = `@${slug}`;
    const pattern = new RegExp(`(?:^|\\s)(${escapeRegExp(token)})(?=$|\\s|[.,!?;:])`, 'i');
    const match = text.match(pattern);
    if (!match) continue;

    hasGroup = true;
    const matchedToken = match[1];
    if (!tokens.includes(matchedToken)) tokens.push(matchedToken);

    const owner = src.owner.trim().toLowerCase();
    if (!owner) continue;
    const prefix = owner.endsWith('/') ? owner : `${owner}/`;
    for (const repo of repos) {
      const full = repo.full_name.toLowerCase();
      if ((full.startsWith(prefix) || full === owner) && !repoIds.includes(repo.id)) {
        repoIds.push(repo.id);
      }
    }
  }

  return { tokens, repoIds, hasGroup };
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand below
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function getMessageCopyText(message: ExtendedChatMessage): string {
  if (message.role === 'user') return message.content;
  if (message.status === 'error') {
    return message.errorRawResponse?.trim()
      ? `Error: ${message.content}\n\nLLM response:\n${message.errorRawResponse}`
      : message.content;
  }
  if (message.content.trim()) return message.content;
  const diffs = message.diffs ?? [];
  if (diffs.length > 0) {
    return diffs
      .map((d) => {
        const lines = flattenSection(d.after ?? d.before);
        return lines.length > 0 ? lines.join('\n') : `${d.heading} (${d.changeKind})`;
      })
      .join('\n\n');
  }
  return '';
}

function CopyMessageButton({ text, label = 'Copy message' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(text);
    if (!ok) return;
    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 1600);
  };

  return (
    <button
      type="button"
      className="icon-btn chat-copy-btn"
      disabled={!text}
      onClick={() => void handleCopy()}
      aria-label={copied ? 'Copied' : label}
      title={copied ? 'Copied' : label === 'Copy error details' ? 'Copy error details' : 'Copy'}
    >
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
    </button>
  );
}

function MentionText({
  text,
  groupTokens,
}: {
  text: string;
  groupTokens: string[];
}) {
  const splitRegex = useMemo(() => {
    if (groupTokens.length === 0) return MENTION_SPLIT_RE;
    const escaped = groupTokens.map((t) => escapeRegExp(t.slice(1))).join('|');
    return new RegExp(
      `(@(?:all|jd|extras|section:[^\\s@]+|repo:[^\\s@]+|vault:[^\\s@]+|${escaped}))`,
      'gi'
    );
  }, [groupTokens]);

  const groupSet = useMemo(
    () => new Set(groupTokens.map((t) => t.toLowerCase())),
    [groupTokens]
  );

  const parts = text.split(splitRegex);
  return (
    <>
      {parts.map((part, index) =>
        /^@(all|jd|extras|section:|repo:|vault:)/i.test(part) ||
        groupSet.has(part.toLowerCase()) ? (
          <span key={`${part}-${index}`} className="mention-chip">
            {part}
          </span>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </>
  );
}

/** Assistant replies render Markdown; plain segments still split @mentions into chips. */
function AssistantMarkdown({ text, groupTokens }: { text: string; groupTokens: string[] }) {
  return (
    <MarkdownContent
      text={text}
      renderText={(segment) => <MentionText text={segment} groupTokens={groupTokens} />}
    />
  );
}

function isUnverifiedRelevant(diff: ChatDiffSection, warning: string): boolean {
  const w = warning.toLowerCase();
  return (
    JSON.stringify(diff.after ?? diff.before ?? {}).toLowerCase().includes(w) ||
    diff.heading.toLowerCase().includes(w)
  );
}

function MessageDiffSection({
  message,
  diff,
  warnings,
}: {
  message: ChatMessage;
  diff: ChatDiffSection;
  warnings: string[];
}) {
  const acceptChatSection = useCvStore((s) => s.acceptChatSection);
  const rejectChatSection = useCvStore((s) => s.rejectChatSection);
  const lines = useMemo(
    () => diffLines(flattenSection(diff.before), flattenSection(diff.after)),
    [diff.before, diff.after]
  );
  const chips = useMemo(() => layoutChips(diff.before, diff.after), [diff.before, diff.after]);

  const hasVisibleChange =
    lines.some((line) => line.type !== 'same') || chips.length > 0 || warnings.length > 0;
  if (!hasVisibleChange) return null;

  return (
    <div className="diff-section">
      <div className="diff-head">
        <span className="diff-heading">{diff.heading}</span>
        <span className="diff-kind">{diff.changeKind}</span>
        {chips.length > 0 && (
          <span className="layout-chips">
            {chips.map((chip) => (
              <span key={chip} className="layout-chip">
                {chip}
              </span>
            ))}
          </span>
        )}
      </div>

      {warnings.length > 0 && (
        <div className="inline-warning" role="note">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>Unverified addition: {warnings.join(', ')}</span>
        </div>
      )}

      <div className="diff-lines">
        {lines.map((line, idx) => (
          <div key={idx} className={`diff-line is-${line.type}`}>
            <span className="diff-sign" aria-hidden="true">
              {line.type === 'add' ? '+' : line.type === 'del' ? '−' : ' '}
            </span>
            <span>{line.text}</span>
          </div>
        ))}
      </div>

      <div className="diff-actions">
        {diff.status === 'pending' ? (
          <>
            <button
              type="button"
              className="btn btn-primary btn-snug"
              onClick={() => acceptChatSection(message.id, diff.sectionId)}
            >
              <Check size={15} />
              Accept
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-snug"
              onClick={() => rejectChatSection(message.id, diff.sectionId)}
            >
              Reject
            </button>
          </>
        ) : diff.status === 'accepted' ? (
          <span className="diff-result is-accepted">
            <Check size={15} aria-hidden="true" />
            Accepted
          </span>
        ) : (
          <span className="diff-result is-rejected">Rejected</span>
        )}
      </div>
    </div>
  );
}

function ChatMessageView({
  message,
  groupTokens,
  revealed,
  onToggleReveal,
  onStopResponse,
}: {
  message: ExtendedChatMessage;
  groupTokens: string[];
  revealed: boolean;
  onToggleReveal: () => void;
  onStopResponse?: () => void;
}) {
  const acceptAllChat = useCvStore((s) => s.acceptAllChat);
  const rejectAllChat = useCvStore((s) => s.rejectAllChat);
  const undoChatMessage = useCvStore((s) => s.undoChatMessage);
  const openDiffPreview = useCvStore(
    (s) => (s as typeof s & { openDiffPreview?: (id: string) => void }).openDiffPreview
  );
  const setPreviewSheetOpen = useCvStore((s) => s.setPreviewSheetOpen);

  const copyText = useMemo(() => getMessageCopyText(message), [message]);
  const [thinkingOpen, setThinkingOpen] = useState(false);
  const reasoningEnabled = useCvStore((s) => s.settings.reasoningEnabled);
  const thinkingPanelId = `thinking-${message.id}`;
  const hasReasoning = Boolean(message.reasoningContent?.trim());

  const handleBubbleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (
      (e.target as HTMLElement).closest(
        'button, a, input, textarea, select, label, [role="button"], .thinking-panel'
      )
    ) {
      return;
    }
    onToggleReveal();
  };

  const thinkingToggle = (label: string) => (
    <button
      type="button"
      className="thinking"
      aria-expanded={thinkingOpen}
      aria-controls={thinkingPanelId}
      onClick={() => setThinkingOpen((v) => !v)}
    >
      <span>{label}</span>
      <span className="thinking-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <ChevronDown
        size={14}
        aria-hidden="true"
        className={`thinking-chevron ${thinkingOpen ? 'is-open' : ''}`}
      />
    </button>
  );

  if (message.role === 'user') {
    return (
      <div className="chat-msg is-user">
        <div className="chat-bubble" onClick={handleBubbleClick}>
          <MentionText text={message.content} groupTokens={groupTokens} />
          <div className="chat-msg-foot is-user">
            {revealed && <CopyMessageButton text={copyText} />}
          </div>
        </div>
      </div>
    );
  }

  const isHelp = message.replyMode === 'help' || message.replyMode === 'vault';
  const diffs = isHelp ? [] : (message.diffs ?? []);
  const warnings = message.unverifiedAdditions ?? [];
  const pending = diffs.filter((d) => d.status === 'pending');
  const anyAccepted = diffs.some((d) => d.status === 'accepted');
  const allRejected = diffs.length > 0 && diffs.every((d) => d.status === 'rejected');
  const anyWarningMatchesDiff = warnings.some((w) =>
    diffs.some((d) => isUnverifiedRelevant(d, w))
  );

  const handleViewInPreview = () => {
    if (openDiffPreview) {
      openDiffPreview(message.id);
    } else {
      setPreviewSheetOpen(true);
    }
  };

  return (
    <div className="chat-msg is-assistant">
      <div
        className="chat-bubble is-flat"
        style={{ background: 'transparent', padding: 0, borderRadius: 0 }}
        onClick={handleBubbleClick}
      >
        {message.status === 'sending' && (
          <div className="thinking-wrap">
            {thinkingToggle('Thinking')}
            {thinkingOpen && (
              <div
                id={thinkingPanelId}
                className="thinking-panel"
                role="region"
                aria-label="Model reasoning"
              >
                <p>
                  {message.reasoningContent?.trim() ||
                    (reasoningEnabled
                      ? 'Waiting for the model — reasoning text appears here when the provider returns it.'
                      : 'Reasoning is off in Settings, so the model returns no thinking text. Press Stop to abort this response.')}
                </p>
                <button
                  type="button"
                  className="btn btn-ghost btn-snug thinking-stop"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStopResponse?.();
                  }}
                >
                  <Square size={14} aria-hidden="true" />
                  Stop response
                </button>
              </div>
            )}
          </div>
        )}
        {message.status === 'done' && hasReasoning && (
          <div className="thinking-wrap">
            {thinkingToggle('Thought process')}
            {thinkingOpen && (
              <div
                id={thinkingPanelId}
                className="thinking-panel"
                role="region"
                aria-label="Model reasoning"
              >
                <p>{message.reasoningContent}</p>
              </div>
            )}
          </div>
        )}
        {message.status === 'error' && (
          <div className="chat-error" role="alert">
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{message.content}</span>
          </div>
        )}
        {message.status === 'done' && message.content && (
          <div
            className={
              isHelp
                ? 'chat-text chat-help-text is-reply-text'
                : 'chat-text is-reply-text'
            }
          >
            <AssistantMarkdown text={message.content} groupTokens={groupTokens} />
          </div>
        )}

        {!isHelp && message.applied && (
          <div className="applied-bar">
            <span className="badge-applied">
              <Check size={15} aria-hidden="true" />
              Applied
            </span>
            <button
              type="button"
              className="link-btn"
              onClick={() => undoChatMessage(message.id)}
            >
              <RotateCcw size={15} aria-hidden="true" />
              Undo
            </button>
          </div>
        )}

        {!isHelp && message.undone && !message.applied && (
          <div className="applied-bar">
            <span className="badge-muted">Reverted</span>
          </div>
        )}

        {!isHelp &&
          message.status === 'done' &&
          !message.applied &&
          !message.undone &&
          diffs.length > 0 && (
            <div className="diff-block">
              {diffs.map((diff, index) => {
                const matched = warnings.filter((w) => isUnverifiedRelevant(diff, w));
                const sectionWarnings =
                  matched.length > 0
                    ? matched
                    : index === 0 && warnings.length > 0 && !anyWarningMatchesDiff
                      ? warnings
                      : [];
                return (
                  <MessageDiffSection
                    key={diff.sectionId}
                    message={message}
                    diff={diff}
                    warnings={sectionWarnings}
                  />
                );
              })}

              {allRejected ? (
                <div className="diff-foot">
                  <span className="diff-result is-rejected">All changes rejected</span>
                </div>
              ) : (
                (pending.length > 0 || anyAccepted) && (
                  <div className="diff-foot">
                    {pending.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-snug"
                        onClick={handleViewInPreview}
                      >
                        <Eye size={15} aria-hidden="true" />
                        View in Preview
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-snug"
                      disabled={pending.length === 0}
                      onClick={() => acceptAllChat(message.id)}
                    >
                      Accept All
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-snug"
                      disabled={pending.length === 0}
                      onClick={() => rejectAllChat(message.id)}
                    >
                      Reject All
                    </button>
                  </div>
                )
              )}
            </div>
          )}

        <div className="chat-msg-foot">
          {message.llmLabel && message.status === 'done' ? (
            <div className="chat-meta mono">{message.llmLabel}</div>
          ) : (
            <span />
          )}
          {(revealed || message.status === 'error') && (
            <CopyMessageButton
              text={copyText}
              label={message.status === 'error' ? 'Copy error details' : 'Copy message'}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export function AiChatTab() {
  const cv = useCvStore((s) => s.cv);
  const githubRepos = useCvStore((s) => s.githubRepos);
  const contributions = useCvStore((s) => s.contributions);
  const settings = useCvStore((s) => s.settings) as ExtendedSettings;
  const chatMessages = useCvStore((s) => s.chatMessages) as ExtendedChatMessage[];
  const draft = useCvStore((s) => s.aiDraft);
  const setAiDraft = useCvStore((s) => s.setAiDraft);
  const jobDescription = useCvStore((s) => s.jobDescription);
  const useJdInAi = useCvStore((s) => s.useJdInAi);
  const setUseJdInAi = useCvStore((s) => s.setUseJdInAi);

  const githubSources = useMemo(
    () => settings.githubSources ?? [],
    [settings.githubSources]
  );

  const groupTokens = useMemo(
    () =>
      githubSources
        .map((src) => groupMentionToken(src.label))
        .filter((token) => token.length > 1),
    [githubSources]
  );

  const [revealedMessageId, setRevealedMessageId] = useState<string | null>(null);

  const [mentionState, setMentionState] = useState<{
    start: number;
    query: string;
    index: number;
  } | null>(null);
  const [sending, setSending] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastPromptRef = useRef<string>('');

  const targets = useMemo<ChatMentionTarget[]>(() => {
    const base = buildMentionTargets(cv, githubRepos, contributions);
    const groupTargets: ChatMentionTarget[] = githubSources
      .filter((src) => slugMention(src.label).length > 0)
      .map((src) => ({
        token: groupMentionToken(src.label),
        label: groupMentionToken(src.label),
        hint: src.owner.trim() ? `${src.owner.trim()} repos` : 'GitHub group',
        kind: 'group',
      }));
    return [...base, ...groupTargets];
  }, [cv, githubRepos, contributions, githubSources]);

  const query = mentionState?.query ?? '';
  const filteredTargets = useMemo(
    () =>
      mentionState
        ? targets.filter((t) => fuzzyMatch(query, `${t.label} ${t.hint}`)).slice(0, 40)
        : [],
    [mentionState, targets, query]
  );
  const mentionOpen = mentionState !== null;
  const activeIndex = Math.min(
    mentionState?.index ?? 0,
    Math.max(0, filteredTargets.length - 1)
  );

  const parsed = useMemo(
    () => parseMentions(draft, cv, githubRepos, contributions),
    [draft, cv, githubRepos, contributions]
  );

  const draftGroups = useMemo(
    () => extractGroupMentions(draft, githubSources, githubRepos),
    [draft, githubSources, githubRepos]
  );

  const trayTokens = useMemo(
    () => Array.from(new Set([...parsed.tokens, ...draftGroups.tokens])),
    [parsed.tokens, draftGroups.tokens]
  );

  useBackHandler(mentionOpen, () => {
    setMentionState(null);
    return true;
  });

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatMessages]);

  const selectTarget = (target: ChatMentionTarget) => {
    if (!mentionState) return;
    const caret = inputRef.current?.selectionStart ?? draft.length;
    const before = draft.slice(0, mentionState.start);
    const after = draft.slice(caret);
    const insertion = `${target.token} `;
    setAiDraft(`${before}${insertion}${after}`);
    setMentionState(null);
    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      const pos = before.length + insertion.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleSend = async (override?: string) => {
    const text = (override ?? draft).trim();
    if (!text || sending) return;

    lastPromptRef.current = text;
    const controller = new AbortController();
    abortRef.current = controller;

    const state = useCvStore.getState();
    const currentSettings = state.settings as ExtendedSettings;
    const currentSources = currentSettings.githubSources ?? [];
    const beforeCv = state.cv;
    const userMsg: ChatMessage = {
      id: uid('user'),
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
      status: 'done',
    };
    const assistantId = uid('ai');
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
      status: 'sending',
    };
    state.addChatMessage(userMsg);
    state.addChatMessage(assistantMsg);
    if (override === undefined) state.setAiDraft('');
    setMentionState(null);
    setSending(true);

    try {
      const request = buildAiEditRequest(
        text,
        beforeCv,
        state.settings,
        state.useJdInAi ? state.jobDescription : '',
        state.githubRepos,
        state.contributions
      );

      const groupMentions = extractGroupMentions(text, currentSources, state.githubRepos);
      if (groupMentions.hasGroup) {
        request.selected_repo_ids = Array.from(
          new Set([...request.selected_repo_ids, ...groupMentions.repoIds])
        );
        request.include_github = true;
      }

      if (request.llm_override) {
        request.llm_override = {
          ...request.llm_override,
          max_tokens:
            request.llm_override.max_tokens ?? currentSettings.maxTokens ?? 4096,
          temperature:
            request.llm_override.temperature ?? currentSettings.temperature ?? 0.2,
          reasoning_enabled:
            request.llm_override.reasoning_enabled ??
            currentSettings.reasoningEnabled ??
            false,
        };
      }

      const aiEditFn = api.aiEdit as (
        payload: AiEditRequest,
        baseUrl?: string,
        signal?: AbortSignal
      ) => Promise<AiEditResponse>;
      const response = await aiEditFn(
        request,
        state.settings.backendUrl,
        controller.signal
      );

      const label = `${response.llm_provider} · ${response.llm_model}`;
      const latestStore = useCvStore.getState() as ReturnType<
        typeof useCvStore.getState
      > & {
        completeChatHelp?: (
          id: string,
          message: string,
          llmLabel: string,
          reasoningContent?: string
        ) => void;
      };

      const reasoningText = response.reasoning_content?.trim()
        ? response.reasoning_content
        : undefined;
      const createdVaultEntries = response.created_vault_entries ?? [];
      const isVaultResponse =
        response.reply_mode === 'vault' || createdVaultEntries.length > 0;

      if (isVaultResponse) {
        for (const entry of createdVaultEntries) {
          latestStore.addLocalContribution(entry);
        }
        const vaultText =
          (response.assistant_message ?? '').trim() ||
          (createdVaultEntries.length > 0
            ? `Added ${createdVaultEntries.length} Vault ${
                createdVaultEntries.length === 1 ? 'entry' : 'entries'
              }.`
            : 'Vault updated.');
        if (latestStore.completeChatHelp) {
          latestStore.completeChatHelp(assistantId, vaultText, label, reasoningText);
        } else {
          latestStore.updateChatMessage(assistantId, {
            status: 'done',
            content: vaultText,
            llmLabel: label,
            replyMode: 'help',
          } as Partial<ChatMessage>);
        }
      } else if (response.reply_mode === 'help') {
        const helpText = response.assistant_message ?? 'No response.';
        if (latestStore.completeChatHelp) {
          latestStore.completeChatHelp(assistantId, helpText, label, reasoningText);
        } else {
          latestStore.updateChatMessage(assistantId, {
            status: 'done',
            content: helpText,
            llmLabel: label,
            replyMode: 'help',
          } as Partial<ChatMessage>);
        }
      } else {
        latestStore.completeChatEdit(assistantId, {
          beforeCv,
          proposedCv: response.proposed_cv,
          assistantMessage: response.assistant_message ?? undefined,
          reasoningContent: reasoningText,
          unverifiedAdditions: response.ats_report.unverified_additions,
          llmLabel: label,
        });
      }
    } catch (err) {
      const isAbort =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError');
      const latestStore = useCvStore.getState();
      if (isAbort) {
        latestStore.updateChatMessage(assistantId, {
          status: 'done',
          content: 'Stopped',
          replyMode: 'help',
        } as Partial<ChatMessage>);
        latestStore.setAiDraft(lastPromptRef.current);
        window.requestAnimationFrame(() => {
          const el = inputRef.current;
          if (!el) return;
          el.focus();
          const pos = lastPromptRef.current.length;
          el.setSelectionRange(pos, pos);
        });
      } else {
        let rawResponse: string | undefined;
        if (err instanceof Error && 'rawResponse' in err) {
          const candidate = (err as { rawResponse?: unknown }).rawResponse;
          if (typeof candidate === 'string' && candidate.trim()) {
            rawResponse = candidate;
          }
        }
        latestStore.failChatEdit(
          assistantId,
          err instanceof Error ? err.message : 'Request failed',
          rawResponse
        );
      }
    } finally {
      abortRef.current = null;
      setSending(false);
    }
  };

  const handleSuggestionClick = (suggestion: string) => {
    if (suggestion === 'Add to vault') {
      const starter = 'Add to my Vault: ';
      setAiDraft(starter);
      setMentionState(null);
      window.requestAnimationFrame(() => {
        const el = inputRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(starter.length, starter.length);
      });
      return;
    }
    void handleSend(suggestion);
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        if (filteredTargets.length > 0) {
          setMentionState((prev) =>
            prev ? { ...prev, index: (activeIndex + 1) % filteredTargets.length } : prev
          );
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        if (filteredTargets.length > 0) {
          setMentionState((prev) =>
            prev
              ? {
                  ...prev,
                  index:
                    (activeIndex - 1 + filteredTargets.length) % filteredTargets.length,
                }
              : prev
          );
        }
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        const target = filteredTargets[activeIndex];
        if (target) selectTarget(target);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setMentionState(null);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const hasJd = jobDescription.trim().length > 0;

  return (
    <div className="chat-root">
      <div className="chat-scroll" ref={scrollRef}>
        {chatMessages.length === 0 ? (
          <div
            className="chat-empty chat-empty-compact"
            style={{ padding: '10px 8px', gap: 6 }}
          >
            <div style={{ transform: 'scale(0.82)', margin: '-6px 0', lineHeight: 0 }}>
              <EmptyAiArtwork />
            </div>
            <div className="suggestion-row">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="suggestion-chip"
                  disabled={sending}
                  onClick={() => handleSuggestionClick(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          chatMessages.map((message) => (
            <ChatMessageView
              key={message.id}
              message={message}
              groupTokens={groupTokens}
              revealed={revealedMessageId === message.id}
              onToggleReveal={() =>
                setRevealedMessageId((prev) => (prev === message.id ? null : message.id))
              }
              onStopResponse={handleStop}
            />
          ))
        )}
      </div>

      <div className="composer-wrap">
        {mentionOpen && (
          <div className="mention-popover" role="listbox" aria-label="Mention targets">
            {filteredTargets.length === 0 ? (
              <div className="mention-empty">No matches</div>
            ) : (
              filteredTargets.map((target, index) => (
                <button
                  key={`${target.kind}-${target.token}-${target.repoId ?? ''}`}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  className={`mention-option ${index === activeIndex ? 'is-active' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectTarget(target)}
                >
                  <span className="mention-option-token">{target.label}</span>
                  <span className="mention-option-hint">{target.hint}</span>
                </button>
              ))
            )}
          </div>
        )}

        {(hasJd || trayTokens.length > 0) && (
          <div className="mention-tray" aria-label="Context and mentions">
            {hasJd && (
              <button
                type="button"
                className={`use-jd-toggle ${useJdInAi ? 'is-on' : ''}`}
                aria-pressed={useJdInAi}
                title="Toggle autofilled JD context"
                onClick={() => setUseJdInAi(!useJdInAi)}
              >
                <Briefcase size={14} aria-hidden="true" />
                {useJdInAi ? 'Use JD' : 'JD off'}
              </button>
            )}
            {trayTokens.map((token) => (
              <button
                key={token}
                type="button"
                className="mention-tray-chip"
                title={`Remove ${token}`}
                onClick={() => {
                  setAiDraft(removeMentionToken(draft, token));
                  setMentionState(null);
                }}
              >
                {token}
                <X size={14} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}

        <div className="composer">
          <textarea
            ref={inputRef}
            className="field-textarea composer-input"
            rows={1}
            placeholder="Ask AI… (@ to target)"
            aria-label="Message AI"
            value={draft}
            onChange={(e) => {
              const value = e.target.value;
              setAiDraft(value);
              const caret = e.target.selectionStart ?? value.length;
              const mq = findMentionQuery(value, caret);
              if (mq) setMentionState({ start: mq.start, query: mq.query, index: 0 });
              else setMentionState(null);
            }}
            onKeyDown={handleComposerKeyDown}
          />
          {sending ? (
            <button
              type="button"
              className="icon-btn send-btn is-stop"
              onClick={handleStop}
              aria-label="Stop generating"
              title="Stop"
            >
              <Square size={18} fill="currentColor" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className="icon-btn send-btn"
              disabled={!draft.trim()}
              onClick={() => void handleSend()}
              aria-label="Send message"
              title="Send"
            >
              <ArrowUp size={22} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
