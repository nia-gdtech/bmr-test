export default function ForbiddenPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
      <h1 className="text-2xl font-semibold">403 Forbidden</h1>
      <p className="mt-2 text-slate-600">
        Your role does not have access to this page.
      </p>
      <a href="/dashboard" className="btn-primary mt-6 w-fit">
        Go to Dashboard
      </a>
    </div>
  );
}
