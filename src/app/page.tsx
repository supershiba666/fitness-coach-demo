import { Page } from "@/components/page";
import { TraineeSearch } from "@/components/trainee-search";

export default function SearchPage() {
  return (
    <Page title="學員搜尋">
      <div className="max-w-2xl">
        <TraineeSearch />
      </div>
    </Page>
  );
}
