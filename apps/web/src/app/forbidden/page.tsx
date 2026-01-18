export default function ForbiddenPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
      <h1 className="text-2xl font-semibold">403 Forbidden</h1>
      <p className="mt-2 text-zinc-600">
        Your role does not have access to this page.
      </p>
      <a
        href="/dashboard"
        className="mt-6 inline-flex w-fit rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
      >
        Go to Dashboard
      </a>
    </div>
  );
}
