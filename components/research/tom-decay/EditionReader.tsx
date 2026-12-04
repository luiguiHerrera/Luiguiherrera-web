"use client";

import { useEffect, useRef } from "react";
import { mountReader } from "./mount-reader";

export function EditionReader({ lang }: { lang: "es" | "en" }) {
  const anchor = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const edition = anchor.current?.closest<HTMLElement>("#edition");
    if (edition) return mountReader(edition, lang);
  }, [lang]);
  return <span hidden ref={anchor} />;
}
