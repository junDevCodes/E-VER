import { Suspense } from "react";
import GoogleCallbackHandler from "@/components/login/GoogleCallbackHandler";

export default function GoogleCallbackPage() {
  return (
    <Suspense fallback={null}>
      <GoogleCallbackHandler />
    </Suspense>
  );
}
