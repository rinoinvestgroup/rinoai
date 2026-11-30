import { Empty } from "./charts/Simple";
import { PageHead } from "./PageHead";

export function NoData() {
  return (
    <>
      <PageHead title="Welcome to TICK" period={false} />
      <Empty title="No data yet">
        <p>Load demo data with <code>pnpm db:seed</code>, or connect Bitrix24 in <a href="/settings" style={{ color: "var(--accent)" }}>Settings</a> and press “Run now”.</p>
      </Empty>
    </>
  );
}
