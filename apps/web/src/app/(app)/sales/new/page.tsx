import { redirect } from "next/navigation";

export default async function NewSalePage() {
  redirect("/sales?mode=new");
}
