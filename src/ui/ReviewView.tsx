/**
 * 审稿：合成前过一遍脚本。点说话人换人、改文字、删一句或加一句；编辑停顿后自动保存到草稿，
 * 关掉也能回来接着审。「开始合成」把当前草稿交给后台任务。
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, AudioLines, ChevronDown, Plus, X } from "lucide-react";
import { useI18n } from "@tau/plugins";
import { Textarea, Button, IconButton, Menu, cn, toast } from "@tau/ui";
import type { Draft, Episode, ScriptLine } from "../data/model";
import { messages } from "../i18n";
import { useEpisodeNoticeSurface, useRuntime } from "../runtime";
import { Avatar, ICON, Legend, tone } from "./bits";

/** 按中文约每分钟 260 字估算 */
const estimate = (
  lines: ScriptLine[],
  t: (key: "time.minSec", values?: Record<string, string | number | boolean>) => string
) => {
  const chars = lines.reduce((sum, line) => sum + line.text.length, 0);
  const seconds = Math.round((chars / 260) * 60);
  return t("time.minSec", { min: Math.floor(seconds / 60), sec: seconds % 60 });
};

const fitTextareaHeight = (textarea: HTMLTextAreaElement) => {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
};

function ScriptTextarea({ value, onChange }: { value: string; onChange(value: string): void }) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    if (ref.current) fitTextareaHeight(ref.current);
  }, [value]);

  useLayoutEffect(() => {
    const textarea = ref.current;
    if (!textarea) return;
    let width = textarea.clientWidth;
    const observer = new ResizeObserver(() => {
      if (textarea.clientWidth === width) return;
      width = textarea.clientWidth;
      fitTextareaHeight(textarea);
    });
    observer.observe(textarea);
    return () => observer.disconnect();
  }, []);

  return (
    <Textarea
      data-unstyled
      ref={ref}
      rows={1}
      value={value}
      onInput={event => fitTextareaHeight(event.currentTarget)}
      onChange={event => onChange(event.currentTarget.value)}
      className="pc:text-ink-1 pc:focus:bg-surface pc:focus:shadow-[0_0_0_1px_var(--tau-accent),var(--tau-focus-ring)] pc:w-full pc:resize-none pc:overflow-hidden pc:rounded-[6px] pc:border-0 pc:bg-transparent pc:px-1.5 pc:py-px pc:leading-[1.75] pc:outline-none"
    />
  );
}

export function ReviewView({ episode, onBack }: { episode: Episode; onBack(): void }) {
  const { t } = useI18n(messages);
  const { data, jobs, notices } = useRuntime();
  useEpisodeNoticeSurface(candidate => candidate.id === episode.id);
  useEffect(() => notices.dismiss(episode.id), [notices, episode.id]);
  const [draft, setDraft] = useState<Draft>(() => episode.draft!);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const save = (next: Draft) =>
    data.patch(episode.id, current => (current.status === "review" ? { draft: next } : null));

  useEffect(() => {
    if (!dirty.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      dirty.current = false;
      void save(draft).catch(() => toast.error(t("review.draftSaveFailed")));
    }, 600);
    return () => clearTimeout(timer.current);
  }, [draft]);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  // 离开页面时把没来得及保存的修改写进草稿
  useEffect(
    () => () => {
      if (dirty.current) void save(draftRef.current);
    },
    []
  );

  const update = (change: (lines: ScriptLine[]) => ScriptLine[]) => {
    dirty.current = true;
    setDraft(current => ({ ...current, lines: change(current.lines) }));
  };

  const confirm = async () => {
    const lines = draft.lines
      .map(line => ({ ...line, text: line.text.trim() }))
      .filter(line => line.text);
    if (!lines.length) return toast.error(t("review.empty"));
    clearTimeout(timer.current);
    dirty.current = false;
    try {
      await jobs.confirmReview(episode.id, { ...draft, lines });
      toast.success(t("review.started"));
      onBack();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("review.startFailed"));
    }
  };
  const discard = async () => {
    clearTimeout(timer.current);
    dirty.current = false;
    await jobs.discard(episode.id);
    onBack();
  };

  return (
    <div className="pc:mx-auto pc:max-w-[760px] pc:px-8 pc:pb-10">
      <div className="pc:bg-surface pc:border-line-2 pc:sticky pc:top-0 pc:z-[3] pc:mb-2.5 pc:flex pc:items-center pc:gap-2 pc:border-b pc:py-3">
        <IconButton aria-label={t("review.back")} onClick={onBack}>
          <ArrowLeft {...ICON} />
        </IconButton>
        <div className="pc:min-w-0">
          <div className="pc:truncate pc:text-[15px] pc:font-semibold">
            {t("review.title", { title: draft.title })}
          </div>
          <div className="pc:text-ink-3 pc:flex pc:flex-wrap pc:items-center pc:gap-2 pc:text-[12px]">
            {t("review.meta", { count: draft.lines.length, time: estimate(draft.lines, t) })}
            <Legend speakers={draft.speakers} />
          </div>
        </div>
        <span className="pc:flex-1" />
        <Button size="sm" variant="ghost" onClick={() => void discard()}>
          {t("review.discard")}
        </Button>
        <Button size="sm" variant="primary" icon={AudioLines} onClick={() => void confirm()}>
          {t("review.start")}
        </Button>
      </div>

      {draft.lines.map((line, index) => {
        const speaker = draft.speakers[line.speaker];
        return (
          <div
            key={index}
            className="pc:group pc:hover:bg-hover pc:rounded-tau-sm pc:grid pc:grid-cols-[110px_minmax(0,1fr)_28px] pc:items-start pc:gap-2.5 pc:px-1.5 pc:py-2"
          >
            <Menu
              trigger={
                <button
                  type="button"
                  className={cn(
                    "pc:inline-flex pc:h-[26px] pc:items-center pc:gap-1.5 pc:rounded-[6px] pc:px-1.5 pc:text-[12px] pc:font-semibold",
                    tone(speaker?.tone ?? 1).text
                  )}
                >
                  {speaker && <Avatar speaker={speaker} />}
                  <span className="pc:truncate">{speaker?.name}</span>
                  {draft.speakers.length > 1 && (
                    <ChevronDown size={12} strokeWidth={1.75} className="pc:text-ink-3" />
                  )}
                </button>
              }
            >
              {draft.speakers.map((item, i) => (
                <Menu.Item
                  key={i}
                  onSelect={() =>
                    update(lines => lines.map((l, j) => (j === index ? { ...l, speaker: i } : l)))
                  }
                >
                  {item.name}
                </Menu.Item>
              ))}
            </Menu>
            <ScriptTextarea
              value={line.text}
              onChange={text =>
                update(lines => lines.map((l, j) => (j === index ? { ...l, text } : l)))
              }
            />
            <IconButton
              aria-label={t("review.deleteLine")}
              className="pc:opacity-0 pc:group-hover:opacity-100"
              onClick={() => update(lines => lines.filter((_, j) => j !== index))}
            >
              <X size={14} strokeWidth={1.75} />
            </IconButton>
          </div>
        );
      })}
      <button
        type="button"
        onClick={() =>
          update(lines => [
            ...lines,
            {
              speaker: lines.length
                ? (lines[lines.length - 1].speaker + 1) % draft.speakers.length
                : 0,
              text: "",
              start: 0,
              duration: 0,
            },
          ])
        }
        className="pc:text-ink-3 pc:hover:text-accent-text pc:flex pc:items-center pc:gap-1.5 pc:px-1.5 pc:py-2 pc:text-[12.5px]"
      >
        <Plus size={14} strokeWidth={1.75} />
        {t("review.addLine")}
      </button>
      <div className="pc:text-ink-3 pc:px-1.5 pc:pt-1.5 pc:text-[12px]">{t("review.hint")}</div>
    </div>
  );
}
