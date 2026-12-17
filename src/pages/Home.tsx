export function Home() {
  return (
    <main className="min-h-screen bg-stone-50 px-6 py-24 text-stone-900">
      <section className="mx-auto max-w-3xl border-t-4 border-teal-700 pt-8">
        <h1 className="text-5xl font-semibold tracking-tight">
          Classroom Survey
        </h1>
        <p className="mt-4 text-xl text-stone-700">
          Quick in-class understanding checks.
        </p>
        <button
          type="button"
          disabled
          className="mt-8 rounded-md bg-stone-200 px-5 py-3 text-stone-700"
        >
          Instructor login coming soon
        </button>
      </section>
    </main>
  );
}
