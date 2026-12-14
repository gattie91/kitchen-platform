import { getOrg } from "@/lib/data";
import Nav from "./nav";

export default async function OrgLayout({ children, params }: { children: React.ReactNode; params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const org = await getOrg(slug);
  return (
    <>
      <header><div className="in"><h1><a href={`/k/${org.slug}/recipes`}>{org.name}</a></h1><Nav slug={org.slug} /></div></header>
      <main>{children}</main>
    </>
  );
}
