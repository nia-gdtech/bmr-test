import { redirect } from "next/navigation";

export default async function NewSalePage() {
  redirect("/sales?add=1&mode=new");
}
