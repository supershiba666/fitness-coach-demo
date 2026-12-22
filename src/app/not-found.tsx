import Link from "next/link";
import { Page } from "@/components/page";

export default function NotFound() {
  return (
    <Page title="找不到這個頁面">
      <Link href="/" className="inline-flex min-h-11 items-center text-brand underline underline-offset-4">
        回到學員搜尋
      </Link>
    </Page>
  );
}
