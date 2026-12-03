"use client";

export interface TabItem {
  id: string;
  label: string;
}

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: TabItem[];
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div role="tablist" className="flex items-center gap-4 border-b border-border-1">
      {tabs.map((t) => {
        const isActive = t.id === active;
        return (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(t.id)}
            className={`-mb-px border-b-2 px-0.5 py-2 text-[13px] font-medium transition-colors ${
              isActive
                ? "border-blue-strong text-charcoal"
                : "border-transparent text-text-muted hover:text-charcoal"
            }`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
