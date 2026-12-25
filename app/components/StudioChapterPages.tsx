"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { paginateFixedText } from "../lib/fixedBookLayout";

type StudioChapterPagesProps = {
  chapterId: string;
  chapterNumber: number;
  content: string;
  disabled?: boolean;
  onChange: (content: string) => void;
};

const PAGE_HEIGHT = 260;
const LINE_HEIGHT = 32;
const PARAGRAPH_GAP = 16;

export default function StudioChapterPages({
  chapterId,
  chapterNumber,
  content,
  disabled = false,
  onChange,
}: StudioChapterPagesProps) {
  const [boxWidth, setBoxWidth] = useState(560);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const textareaRefs = useRef<Array<HTMLTextAreaElement | null>>([]);
  const pendingCaret = useRef<number | null>(null);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const width = element.clientWidth - 32;
      if (width > 80) setBoxWidth((current) => (current === width ? current : width));
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [chapterId]);

  const segments = useMemo(() => {
    const pages = paginateFixedText(content, {
      maxWidth: boxWidth,
      maxHeight: PAGE_HEIGHT - 28,
      lineHeight: LINE_HEIGHT,
      paragraphGap: PARAGRAPH_GAP,
      fontSize: 16,
      serif: true,
    });
    return pages.length > 0 ? pages : [{
      text: "",
      start: 0,
      end: 0,
      leadingWhitespace: "",
      trailingWhitespace: "",
      continuation: false,
    }];
  }, [boxWidth, content]);

  useEffect(() => {
    const absoluteCaret = pendingCaret.current;
    if (absoluteCaret === null) return;
    pendingCaret.current = null;
    const targetIndex = segments.findIndex((segment) => {
      const start = segment.start + segment.leadingWhitespace.length;
      const end = segment.end - segment.trailingWhitespace.length;
      return absoluteCaret >= start && absoluteCaret <= Math.max(start, end);
    });
    const index = targetIndex >= 0 ? targetIndex : segments.length - 1;
    const target = segments[index];
    const element = textareaRefs.current[index];
    if (!target || !element) return;
    const relative = Math.max(0, Math.min(target.text.length, absoluteCaret - (target.start + target.leadingWhitespace.length)));
    element.focus();
    element.setSelectionRange(relative, relative);
  }, [content, segments]);

  const handleSegmentChange = (
    index: number,
    segment: { start: number; end: number; leadingWhitespace: string; trailingWhitespace: string },
    value: string,
    selectionStart: number,
  ) => {
    const leading = segment.leadingWhitespace;
    const trailing = segment.trailingWhitespace;
    const absoluteCaret = segment.start + leading.length + selectionStart;
    const nextContent = content.slice(0, segment.start) + leading + value + trailing + content.slice(segment.end);
    pendingCaret.current = absoluteCaret;
    onChange(nextContent);
    void index;
  };

  return (
    <div ref={containerRef} className="mt-3 grid gap-3">
      {segments.map((segment, index) => (
        <div key={`${chapterId}-page-${index}`} className="grid gap-1.5">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
            <span>Page {index + 1}</span>
            <span>{chapterNumber}{segment.continuation ? " · continued" : ""}</span>
          </div>
          <textarea
            ref={(element) => {
              textareaRefs.current[index] = element;
            }}
            value={segment.text}
            onChange={(event) => handleSegmentChange(index, segment, event.target.value, event.target.selectionStart ?? event.target.value.length)}
            placeholder={index === 0 ? "Write chapter text..." : "Continuation of this chapter"}
            disabled={disabled}
            className="h-[260px] w-full resize-none overflow-hidden rounded-xl border border-white/[0.1] bg-[#101622] p-4 font-serif text-base leading-8 text-slate-100 placeholder:text-slate-500 focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
          />
        </div>
      ))}
    </div>
  );
}
