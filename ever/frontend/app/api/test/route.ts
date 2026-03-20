import { headers } from "next/headers";

export async function PUT(request: Request) {
  const headersList = await headers();
  const userAgent = headersList.get("user-agent");

  console.log("req:", request);
  console.log("ua:", userAgent);

  return Response.json({ message: "Hello" });
}

export async function GET() {
  return Response.json({ message: "haefjaoefajwf" });
}
