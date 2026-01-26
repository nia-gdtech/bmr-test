import { redirect } from "next/navigation";

export default async function InvoiceListRedirect() {
  redirect("/sales");
}
