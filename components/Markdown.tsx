"use client";

import { useState, type ReactNode } from "react";
import type { Channel, Emoji, Member } from "@/lib/types";

type Props = {
  text: string;
  members: Member[];
  channels: Channel[];
  emojis?: Emoji[];
  onChannelClick?: (channelId: string) => void;
  compact?: boolean;
};

function Spoiler({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className={`spoiler ${open ? "revealed" : ""}`}
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        setOpen((v) => !v);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") setOpen((v) => !v);
      }}
    >
      {children}
    </span>
  );
}

function inline(
  text: string,
  keyBase: string,
  ctx: Props,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let i = 0;
  let buf = "";
  const push = (n: ReactNode) => {
    if (buf) {
      nodes.push(buf);
      buf = "";
    }
    nodes.push(n);
  };
  const flush = () => {
    if (buf) {
      nodes.push(buf);
      buf = "";
    }
  };

  while (i < text.length) {
    const rest = text.slice(i);
    // escaped char
    if (rest[0] === "\\" && i + 1 < text.length) {
      buf += text[i + 1];
      i += 2;
      continue;
    }
    // inline code
    if (rest[0] === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i + 1) {
        flush();
        push(
          <code key={`${keyBase}-c${i}`} className="md-code">
            {text.slice(i + 1, end)}
          </code>,
        );
        i = end + 1;
        continue;
      }
    }
    // spoiler ||text||
    if (rest.startsWith("||")) {
      const end = text.indexOf("||", i + 2);
      if (end > i + 1) {
        flush();
        push(<Spoiler key={`${keyBase}-s${i}`}>{text.slice(i + 2, end)}</Spoiler>);
        i = end + 2;
        continue;
      }
    }
    // bold **text** or __underline__
    if (rest.startsWith("**") || rest.startsWith("__")) {
      const marker = rest.slice(0, 2);
      const end = text.indexOf(marker, i + 2);
      if (end > i + 2) {
        flush();
        const inner = text.slice(i + 2, end);
        push(
          marker === "**" ? (
            <strong key={`${keyBase}-b${i}`}>{inline(inner, `${keyBase}-b${i}`, ctx)}</strong>
          ) : (
            <u key={`${keyBase}-u${i}`}>{inline(inner, `${keyBase}-u${i}`, ctx)}</u>
          ),
        );
        i = end + 2;
        continue;
      }
    }
    // strikethrough ~~text~~
    if (rest.startsWith("~~")) {
      const end = text.indexOf("~~", i + 2);
      if (end > i + 2) {
        flush();
        push(
          <s key={`${keyBase}-st${i}`} className="opacity-80">
            {text.slice(i + 2, end)}
          </s>,
        );
        i = end + 2;
        continue;
      }
    }
    // italic *text* or _text_
    if ((rest[0] === "*" && rest[1] !== "*") || (rest[0] === "_" && rest[1] !== "_")) {
      const marker = rest[0];
      const end = text.indexOf(marker, i + 1);
      if (end > i + 1 && !/\s/.test(text[end - 1])) {
        flush();
        push(<em key={`${keyBase}-i${i}`}>{inline(text.slice(i + 1, end), `${keyBase}-i${i}`, ctx)}</em>);
        i = end + 1;
        continue;
      }
    }
    // channel link <#id>
    const chMatch = /^<#([a-zA-Z0-9_-]+)>/.exec(rest);
    if (chMatch) {
      const ch = ctx.channels.find((c) => c.id === chMatch[1]);
      if (ch) {
        flush();
        push(
          <button
            key={`${keyBase}-ch${i}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              ctx.onChannelClick?.(ch.id);
            }}
            className="mention"
          >
            #{ch.name}
          </button>,
        );
        i += chMatch[0].length;
        continue;
      }
    }
    // user mention <@id> or <@!id>
    const uMatch = /^<@!?([a-zA-Z0-9_-]+)>/.exec(rest);
    if (uMatch) {
      const m = ctx.members.find((x) => x.id === uMatch[1]);
      if (m) {
        flush();
        push(
          <span
            key={`${keyBase}-m${i}`}
            className="mention"
            style={{ color: m.color }}
          >
            @{m.name}
          </span>,
        );
        i += uMatch[0].length;
        continue;
      }
    }
    // @everyone / @here
    const everyone = /^@(everyone|here)\b/.exec(rest);
    if (everyone) {
      flush();
      push(
        <span key={`${keyBase}-e${i}`} className="mention">
          @{everyone[1]}
        </span>,
      );
      i += everyone[0].length;
      continue;
    }
    // @Name mention
    const nameMatch = /^@([A-Za-z0-9_]+)/.exec(rest);
    if (nameMatch) {
      const m = ctx.members.find((x) => x.name.toLowerCase() === nameMatch[1].toLowerCase());
      if (m) {
        flush();
        push(
          <span key={`${keyBase}-n${i}`} className="mention" style={{ color: m.color }}>
            @{m.name}
          </span>,
        );
        i += nameMatch[0].length;
        continue;
      }
    }
    // custom emoji :name:
    const emojiMatch = /^:([a-zA-Z0-9_]+):/.exec(rest);
    if (emojiMatch && ctx.emojis?.length) {
      const em = ctx.emojis.find((e) => e.name === emojiMatch[1]);
      if (em) {
        flush();
        push(
          em.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${keyBase}-em${i}`}
              src={em.url}
              alt={`:${em.name}:`}
              title={`:${em.name}:`}
              className="mx-0.5 inline-block h-[1.35em] w-[1.35em] max-w-none align-[-0.3em] object-contain"
            />
          ) : (
            <span key={`${keyBase}-em${i}`} title={`:${em.name}:`}>
              {em.emoji}
            </span>
          ),
        );
        i += emojiMatch[0].length;
        continue;
      }
    }
    // link
    const linkMatch = /^https?:\/\/[^\s<>()]+/.exec(rest);
    if (linkMatch) {
      const url = linkMatch[0].replace(/[.,;!?]+$/, "");
      flush();
      push(
        <a
          key={`${keyBase}-a${i}`}
          href={url}
          target="_blank"
          rel="noreferrer noopener"
          className="text-link hover:underline break-all"
          onClick={(e) => e.stopPropagation()}
        >
          {url}
        </a>,
      );
      i += url.length;
      continue;
    }
    buf += text[i];
    i++;
  }
  flush();
  return nodes;
}

export default function Markdown(props: Props) {
  const { text } = props;
  const blocks = text.split(/```/);
  const out: ReactNode[] = [];
  blocks.forEach((block, idx) => {
    if (idx % 2 === 1) {
      // code block, first line may be a language
      const lines = block.replace(/^\n/, "").split("\n");
      const first = lines[0]?.trim() ?? "";
      const hasLang = /^[a-zA-Z0-9_+-]+$/.test(first) && lines.length > 1;
      const code = hasLang ? lines.slice(1).join("\n") : lines.join("\n");
      out.push(
        <pre key={`pre-${idx}`} className="md-pre">
          <code>{code}</code>
        </pre>,
      );
      return;
    }
    const lines = block.split("\n");
    const parts: ReactNode[] = [];
    lines.forEach((line, li) => {
      const isQuote = line.startsWith("> ");
      const content = isQuote ? line.slice(2) : line;
      const rendered = inline(content, `l${idx}-${li}`, props);
      if (isQuote) {
        parts.push(
          <div key={`q-${idx}-${li}`} className="md-quote">
            {rendered}
          </div>,
        );
      } else {
        parts.push(
          <span key={`t-${idx}-${li}`}>
            {rendered}
            {li < lines.length - 1 ? <br /> : null}
          </span>,
        );
      }
    });
    out.push(<span key={`blk-${idx}`}>{parts}</span>);
  });
  return <span className="whitespace-pre-wrap break-words">{out}</span>;
}
