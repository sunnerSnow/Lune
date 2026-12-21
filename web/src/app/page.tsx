import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Landing } from "@/components/landing/landing";
import { getSessionUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: { absolute: "Luné｜輕輕記下，慢慢看懂自己" },
  description:
    "Luné 是手機優先的生理期與身體狀態紀錄工具。打開就知道今天是週期第幾天，點幾下記好經血量、症狀與心情；預測只當參考，資料只屬於你。",
};

/** 首頁：已登入直接進自己的首頁；還沒登入看到對外介紹頁（不用登入，見 proxy.ts 的 PUBLIC_PATHS） */
export default async function Home() {
  if (await getSessionUser()) redirect("/dashboard");
  return <Landing />;
}
