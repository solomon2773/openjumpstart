import { Card, PageHeading } from "@/components/ui";

export function NoAccess() {
  return (
    <>
      <PageHeading title="Not available" />
      <Card className="p-6">
        <p className="text-body">
          Your permission level does not include this screen. Ask a site admin if you
          need it.
        </p>
      </Card>
    </>
  );
}
