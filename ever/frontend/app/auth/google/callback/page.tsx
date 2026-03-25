import GoogleCallbackHandler from "@/components/login/GoogleCallbackHandler";
import { Suspense } from "react";

export default function GoogleCallbackPage() {
  return (
    <Suspense>
      <GoogleCallbackHandler />
    </Suspense>
  );
}
