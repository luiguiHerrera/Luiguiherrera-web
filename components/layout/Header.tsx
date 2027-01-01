"use client";

import { PreserveReportLink as Link } from "./PreserveReportLink";
import { usePathname, useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import type { FocusEvent, KeyboardEvent, MouseEvent, ReactNode } from "react";
import { MarketLabMark } from "@/components/brand/MarketLabMark";
import { LanguageSwitcher } from "@/components/layout/LanguageSwitcher";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { localeFromPathname } from "@/lib/i18n/locales";

const navHrefs = {
  es: {
    home: "/",
    start: "/empezar",
    investor: "/inversionista",
    research: "/investigacion",
    protection: "/simuladordedecisiones",
    resources: "/recursos",
    about: "/sobre-mi",
  },
  en: {
    home: "/en",
    start: "/en/start",
    investor: "/en/investor",
    research: "/en/research",
    protection: "/en/financial-decision-simulator",
    resources: "/en/resources",
    about: "/en/about",
  },
};

type DiagnosticChoice = { href: string; shortLabel: string; minutes: string };

type NavDropdownItem = {
  description: string;
  href: string;
  label: string;
  shortLabel: string;
  choices?: DiagnosticChoice[];
};

function withDiagnosticRestart(href: string) {
  const [pathAndQuery, hash = ""] = href.split("#");
  const [path, query = ""] = pathAndQuery.split("?");
  const params = new URLSearchParams(query);
  params.set("restart", String(Date.now()));
  const nextQuery = params.toString();
  return `${path}${nextQuery ? `?${nextQuery}` : ""}${hash ? `#${hash}` : ""}`;
}

function isDiagnosticHref(href: string) {
  return href === "/diagnostico" ||
    href.startsWith("/diagnostico?") ||
    href === "/en/diagnostic" ||
    href.startsWith("/en/diagnostic?");
}

function HeaderLink({
  ariaCurrent,
  children,
  className,
  href,
  onFollow,
}: {
  ariaCurrent?: "page";
  children: ReactNode;
  className: string;
  href: string;
  onFollow?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const prefetch = pathname === "/analisiscuantitativo" || pathname === "/en/quantitative-analysis" ? false : undefined;

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.currentTarget.target === "_blank" || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !isDiagnosticHref(href)) return;
    onFollow?.();
    event.preventDefault();
    router.push(withDiagnosticRestart(href));
  }

  return (
    <Link prefetch={prefetch} aria-current={ariaCurrent} href={href} onClick={handleClick} className={className}>
      {children}
    </Link>
  );
}

function menuRowClass(desktop: boolean, active = false) {
  if (desktop) {
    return [
      "block rounded-[4px] border-l-2 px-3 py-2.5 text-[11px] text-muted transition hover:border-brass/55 hover:bg-paper hover:text-petrol focus-visible:border-brass/55 focus-visible:bg-paper focus-visible:text-petrol focus-visible:outline-none",
      active ? "border-brass bg-paper text-petrol" : "border-transparent",
    ].join(" ");
  }
  return [
    "block rounded-[4px] border bg-paper/70 px-3 py-2 text-sm text-muted transition hover:border-petrol/35 hover:bg-white hover:text-petrol",
    active ? "border-brass/55 bg-white text-petrol" : "border-line/80",
  ].join(" ");
}

function MenuRowText({ label, description, descriptionId, indicator }: {
  label: string;
  description: string;
  descriptionId?: string;
  indicator?: ReactNode;
}) {
  return (
    <>
      <span className="flex items-center justify-between gap-2 font-semibold text-ink">{label}{indicator}</span>
      <span id={descriptionId} className="block pt-1 text-xs leading-5 xl:text-[11px]">{description}</span>
    </>
  );
}

function DiagnosticChoices({ label, description, choices, flyout = false, onChoose }: {
  label: string;
  description: string;
  choices: DiagnosticChoice[];
  flyout?: boolean;
  onChoose: () => void;
}) {
  const [openedBy, setOpenedBy] = useState<"hover" | "button" | null>(null);
  const expanded = openedBy !== null;
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (flyout && event.key === "ArrowRight") {
      event.preventDefault();
      setOpenedBy("button");
      requestAnimationFrame(() => panel.current?.querySelector("a")?.focus());
    } else if (expanded && (event.key === "Escape" || (flyout && event.key === "ArrowLeft"))) {
      event.preventDefault();
      event.stopPropagation();
      setOpenedBy(null);
      trigger.current?.focus();
    }
  }

  return (
    <div className="relative"
      onPointerEnter={(event) => {
        if (flyout && event.pointerType === "mouse") setOpenedBy((current) => current ?? "hover");
      }}
      onPointerLeave={(event) => {
        if (flyout && event.pointerType === "mouse" && !event.currentTarget.querySelector(":focus-visible")) setOpenedBy(null);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpenedBy(null);
      }}
      onKeyDown={handleKeyDown}
    >
      <button ref={trigger} type="button" aria-label={label} aria-describedby={panelId + "-description"} aria-expanded={expanded} aria-controls={panelId}
        onClick={() => setOpenedBy((current) => current === "button" ? null : "button")}
        className={`${menuRowClass(flyout, expanded)} w-full text-left`}>
        <MenuRowText label={label} description={description} descriptionId={panelId + "-description"} indicator={
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"
            className={`size-3 shrink-0 text-petrol ${flyout ? "" : expanded ? "-rotate-90" : "rotate-90"}`}>
            <path d="m6 3.5 4.5 4.5L6 12.5" />
          </svg>
        } />
      </button>
      <div ref={panel} id={panelId} hidden={!expanded} role="group" aria-label={label}
        className="pt-1 xl:absolute xl:-top-2 xl:left-full xl:z-10 xl:w-56 xl:pt-0 xl:pl-4">
        <div className="grid gap-1 rounded-[6px] border border-line bg-[#fffdf8] p-2 xl:border-t-petrol/55 xl:shadow-[0_18px_42px_rgba(11,52,54,0.12)]">
          {choices.map((choice) => (
            <HeaderLink key={choice.href} href={choice.href} onFollow={() => { setOpenedBy(null); onChoose(); }}
              className={menuRowClass(flyout)}>
              <MenuRowText label={choice.shortLabel} description={`≈${choice.minutes} min`} />
            </HeaderLink>
          ))}
        </div>
      </div>
    </div>
  );
}

function DesktopDropdown({
  href,
  isActive,
  isHome,
  items,
  label,
  pathname,
}: {
  href: string;
  isActive: boolean;
  isHome: boolean;
  items: NavDropdownItem[];
  label: string;
  pathname: string;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLAnchorElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const firstTap = useRef(false);

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowDown" && event.target === trigger.current) {
      event.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("a, button")?.focus());
      return;
    }
    if (event.key !== "Escape") return;
    trigger.current?.focus();
    setOpen(false);
  }

  return (
    <div
      className="relative shrink-0"
      onBlur={handleBlur}
      onFocus={() => setOpen(true)}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={(event) => {
        if (!event.currentTarget.querySelector(":focus-visible")) setOpen(false);
      }}
    >
      <Link
        ref={trigger}
        href={href}
        prefetch={pathname === "/analisiscuantitativo" || pathname === "/en/quantitative-analysis" ? false : undefined}
        aria-current={isActive ? "page" : undefined}
        aria-expanded={open}
        aria-controls={panelId}
        onPointerDown={(event) => {
          // A first tap on a touch screen opens the choices before navigating.
          firstTap.current = event.pointerType === "touch" && !open;
        }}
        onClick={(event) => {
          if (firstTap.current && event.detail > 0) {
            event.preventDefault();
            setOpen(true);
          }
          firstTap.current = false;
        }}
        className={[
          "block border-b px-2 py-1.5 font-medium transition hover:border-petrol hover:text-petrol focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-petrol",
          open ? "border-petrol text-petrol" : isActive ? "border-brass text-petrol" : "border-transparent",
        ].join(" ")}
      >
        {label}
      </Link>
      <div
        id={panelId}
        ref={panel}
        className={`absolute right-0 top-full z-[70] w-[min(21rem,calc(100vw-2rem))] pt-3 transition duration-150 ${
          open ? "visible opacity-100" : "invisible pointer-events-none opacity-0"
        }`}
      >
        <div className={`grid gap-1 rounded-[6px] border border-line border-t-petrol/55 p-2 shadow-[0_18px_42px_rgba(11,52,54,0.12)] ${
          isHome ? "bg-[#fffdf8]/90 backdrop-blur-xl" : "bg-[#fffdf8]"
        }`}>
          {items.map((item) => item.choices ? (
            <DiagnosticChoices key={item.href} label={item.label} description={item.description} choices={item.choices} flyout onChoose={() => setOpen(false)} />
          ) : (
            <HeaderLink
              key={`${item.href}-${item.label}`}
              href={item.href}
              ariaCurrent={pathMatches(pathname, item.href) ? "page" : undefined}
              className={menuRowClass(true, pathMatches(pathname, item.href))}
            >
              <MenuRowText label={item.label} description={item.description} />
            </HeaderLink>
          ))}
        </div>
      </div>
    </div>
  );
}

function DesktopNavLink({ href, isActive, label }: { href: string; isActive: boolean; label: string }) {
  return (
    <HeaderLink
      href={href}
      ariaCurrent={isActive ? "page" : undefined}
      className={[
        "block shrink-0 border-b px-2 py-1.5 font-medium transition hover:border-petrol hover:text-petrol focus-visible:border-petrol focus-visible:text-petrol focus-visible:outline-none",
        isActive ? "border-brass text-petrol" : "border-transparent",
      ].join(" ")}
    >
      {label}
    </HeaderLink>
  );
}

function pathMatches(pathname: string, href: string) {
  const route = href.split(/[?#]/)[0];
  return pathname === route || pathname.startsWith(route + "/");
}

const personalFinancePaths = {
  es: ["/empezar", "/presupuesto", "/deudas", "/diagnostico", "/simuladordedecisiones", "/protege-tu-dinero"],
  en: ["/en/start", "/en/budget", "/en/debt", "/en/diagnostic", "/en/financial-decision-simulator", "/en/protect-your-money"],
} as const;

function HeaderForPathname({ pathname }: { pathname: string }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const prefetch = pathname === "/analisiscuantitativo" || pathname === "/en/quantitative-analysis" ? false : undefined;
  const locale = localeFromPathname(pathname);
  const dictionary = getDictionary(locale);
  const hrefs = navHrefs[locale];
  const isInvestorEntry = pathname === "/inversionista" || pathname === "/en/investor";
  const entryCtaHref = isInvestorEntry ? (locale === "en" ? "/en/dashboard" : "/dashboard") : hrefs.start;
  const entryCtaLabel = isInvestorEntry ? (locale === "en" ? "Open dashboard" : "Ver dashboard") : dictionary.layout.cta;
  const startMenuItems: NavDropdownItem[] = [
    { ...dictionary.layout.diagnosticMenuItem, choices: dictionary.layout.diagnosticItems },
    ...dictionary.layout.startItems.filter((item) => !isDiagnosticHref(item.href)),
  ];
  const navGroups = [
    {
      href: hrefs.start,
      isActive: personalFinancePaths[locale].some((path) => pathMatches(pathname, path)),
      label: dictionary.layout.nav.start,
      items: startMenuItems,
    },
    { href: hrefs.investor, label: dictionary.layout.nav.investor, items: dictionary.layout.investorItems },
    { href: hrefs.research, label: dictionary.layout.nav.research, items: dictionary.layout.researchItems },
    { href: hrefs.resources, label: dictionary.layout.nav.resources, items: dictionary.layout.resourcesItems },
    { href: hrefs.about, label: dictionary.layout.nav.about, items: [] },
  ].map((group) => ({
    ...group,
    isActive: group.isActive ?? (
      pathMatches(pathname, group.href) ||
      group.items.some((item) => pathMatches(pathname, item.href))
    ),
  }));
  const isHome = pathname === "/" || pathname === "/en";

  function handleHeaderKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") setMobileOpen(false);
  }

  return (
    <header onKeyDown={handleHeaderKeyDown} className="sticky top-0 z-50 border-b border-line/80 bg-[#fffdf8]/96 shadow-[0_1px_18px_rgba(11,52,54,0.045)] backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-3 py-2.5 sm:px-4 lg:px-5">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <Link prefetch={prefetch} href={hrefs.home} className="flex min-w-0 flex-1 items-center transition hover:opacity-75">
            <span className="sr-only">{dictionary.layout.brand}</span>
            <MarketLabMark />
          </Link>
        </div>
        <div className="flex items-center gap-2 xl:hidden">
          <LanguageSwitcher />
          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-label={locale === "en" ? "Open navigation" : "Abrir navegación"}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[4px] border border-petrol bg-petrol px-3 py-1.5 text-[11px] font-semibold text-white shadow-[0_8px_18px_rgba(11,52,54,0.10)] transition hover:bg-panel hover:text-petrol"
            onClick={() => setMobileOpen((current) => !current)}
          >
            {mobileOpen ? (locale === "en" ? "Close" : "Cerrar") : (locale === "en" ? "Menu" : "Menú")}
          </button>
        </div>
        <div className="hidden min-w-0 items-center gap-3 xl:flex">
          <nav className="flex min-w-0 items-center gap-4 text-[13px] text-muted">
            {navGroups.map((group) => (
              group.items?.length ? (
                <DesktopDropdown key={group.href} href={group.href} isActive={group.isActive} isHome={isHome} label={group.label} items={group.items} pathname={pathname} />
              ) : (
                <DesktopNavLink key={group.href} href={group.href} isActive={group.isActive} label={group.label} />
              )
            ))}
          </nav>
          <div className="ml-1">
            <LanguageSwitcher />
          </div>
          <HeaderLink href={entryCtaHref} className="inline-flex shrink-0 rounded-[4px] border border-petrol bg-petrol px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_8px_18px_rgba(11,52,54,0.12)] transition hover:bg-panel hover:text-petrol">
            {entryCtaLabel}
          </HeaderLink>
        </div>
      </div>
      {mobileOpen ? (
        <nav className="max-h-[calc(100vh-3.5rem)] overflow-y-auto border-t border-line bg-[#fffdf8] px-4 py-4 xl:hidden">
          <div className="mx-auto grid max-w-7xl gap-2">
            {navGroups.map((group) => (
              <div key={group.href} className="border-b border-line/75 pb-2">
                <HeaderLink
                  href={group.href}
                  ariaCurrent={group.isActive ? "page" : undefined}
                  className={[
                    "flex min-h-10 items-center border-l-2 pl-2 font-semibold transition hover:text-petrol",
                    group.isActive ? "border-brass text-petrol" : "border-transparent text-ink",
                  ].join(" ")}
                >
                  {group.label}
                </HeaderLink>
                {group.items?.length ? (
                  <div className="grid gap-1 pb-2 sm:grid-cols-2">
                    {group.items.map((item: NavDropdownItem) => item.choices ? (
                      <DiagnosticChoices key={item.href} label={item.label} description={item.description} choices={item.choices} onChoose={() => setMobileOpen(false)} />
                    ) : (
                      <HeaderLink
                        key={`${item.href}-${item.label}`}
                        href={item.href}
                        ariaCurrent={pathMatches(pathname, item.href) ? "page" : undefined}
                        className={menuRowClass(false, pathMatches(pathname, item.href))}
                      >
                        <MenuRowText label={item.label} description={item.description} />
                      </HeaderLink>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </nav>
      ) : null}
    </header>
  );
}

export function Header() {
  const pathname = usePathname();
  return <HeaderForPathname key={pathname} pathname={pathname} />;
}
