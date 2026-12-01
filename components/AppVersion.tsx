export default function AppVersion() {
  const version = process.env.NEXT_PUBLIC_APP_VERSION || "development";
  const revision = process.env.NEXT_PUBLIC_APP_REVISION || "unknown";
  return (
    <p
      aria-label="App version"
      title={`Version ${version}; build ${revision}`}
      className="mt-1 text-[10px] text-slate-400 sm:text-xs"
    >
      v{version} ·{" "}
      {revision === "unknown" ? "build unavailable" : revision.slice(0, 7)}
    </p>
  );
}
