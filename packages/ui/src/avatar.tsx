export function Avatar({
  name,
  size = "md",
  dot = false,
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  dot?: boolean;
}) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const sizes = { sm: "size-6 text-[10px]", md: "size-8 text-[12px]", lg: "size-10 text-[14px]" };
  return (
    <span className="relative inline-flex shrink-0">
      <span
        className={`inline-flex items-center justify-center rounded-full bg-electric-blue/10 font-medium text-blue-strong ${sizes[size]}`}
      >
        {initials}
      </span>
      {dot ? (
        <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-panel bg-electric-blue" />
      ) : null}
    </span>
  );
}
