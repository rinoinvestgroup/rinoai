export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="tk-login">
      <form action="/api/auth/login" method="post">
        <div className="tk-brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- small static logo, already resized */}
          <img src="/rino-logo.png" alt="Rino Invest Group" width={960} height={152} />
          <span className="name"><i />TICK</span>
        </div>
        <p className="tk-sub" style={{ margin: 0 }}>Rino Invest Group command centre</p>
        <label className="tk-field">Email<input className="tk-input" name="email" type="email" autoComplete="email" required /></label>
        <label className="tk-field">Password<input className="tk-input" name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p className="tk-error">{error}</p>}
        <button className="tk-btn" type="submit">Sign in</button>
      </form>
    </main>
  );
}
