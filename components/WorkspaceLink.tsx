"use client";
import Link from "next/link";
import { createContext, useContext, type ComponentProps } from "react";
export const NiftydeskContext = createContext(false);
export function workspaceHref(href: string) {
  const [path, suffix = ""] = href.split(/(?=[?#])/s, 2);
  const paths: Record<string, string> = {
    "/market": "/niftydesk/opportunities", "/market/afternoon": "/niftydesk/afternoon",
    "/market/swing": "/niftydesk/swing", "/market/options": "/niftydesk/options",
    "/outcomes": "/niftydesk/journal",
  };
  return (paths[path] || path) + suffix;
}
export default function WorkspaceLink(props: ComponentProps<typeof Link>) {
  const active = useContext(NiftydeskContext);
  return <Link {...props} href={active && typeof props.href === "string" ? workspaceHref(props.href) : props.href} />;
}
