import Link from "@/components/WorkspaceLink";
export default function ScanModeSwitch({
  mode,
}: {
  mode: "intraday" | "swing" | "options";
}) {
  return (
    <nav
      aria-label="Scan mode"
      className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-700 bg-slate-900 p-2"
    >
      {(
        [
          ["intraday", "Intraday", "/market"],
          ["swing", "Swing · 3–5 days", "/market/swing"],
          ["options", "CE / PE", "/market/options"],
        ] as const
      ).map(([key, label, url]) => (
        <Link
          key={key}
          href={url}
          aria-current={mode === key ? "page" : undefined}
          className={`rounded-xl px-3 py-3 text-center text-sm font-semibold ${mode === key ? "bg-teal-700 text-white" : "text-slate-300"}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
