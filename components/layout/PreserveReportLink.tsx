"use client";

import Link from 'next/link';
import { tomDecayEditorial } from '@/lib/research/tom-decay/editorial';
import { usePathname } from 'next/navigation';
import type { ComponentProps } from 'react';

/** Keep the published second report open, including site navigation and language links. */
export function PreserveReportLink(props: ComponentProps<typeof Link>) {
  const pathname = usePathname();
  const preserve = pathname === '/informes/segundo-informe-septiembre-2026';
  // Reading the static study must not prefetch financial routes from the shared navigation.
  const readingStudy = pathname === tomDecayEditorial.es.pathname || pathname === tomDecayEditorial.en.pathname;
  return <Link {...props} prefetch={readingStudy ? false : props.prefetch} {...(preserve ? {target:'_blank', rel:'noopener noreferrer'} : {})} />;
}
