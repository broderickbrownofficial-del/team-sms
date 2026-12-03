export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center">
      <div className="rounded-xl border border-[var(--border-1)] bg-white p-10 text-center">
        <div className="mx-auto mb-4 h-10 w-10 rounded-lg bg-[var(--electric-blue)]" />
        <h1 className="text-lg font-semibold">Team SMS</h1>
        <p className="mt-1 text-[var(--text-secondary)]">
          Private inbox and campaigns. Step 1 scaffolding is in place; the app
          shell arrives in build step 3.
        </p>
      </div>
    </main>
  );
}
