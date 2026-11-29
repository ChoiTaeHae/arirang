import { AccountPicker } from "@/components/account/account-picker";

/** 계정 선택 = 시연용 로그인. 고른 계정은 localStorage 에 보관하고 /club/bitsori 로 들어간다 */
export default function Home() {
  return <AccountPicker clubId="bitsori" />;
}
