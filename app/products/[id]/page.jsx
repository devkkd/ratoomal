import { permanentRedirect } from "next/navigation";

export default async function PluralProductRedirect({ params }) {
  const { id } = await params;
  permanentRedirect(`/product/${id}`);
}
