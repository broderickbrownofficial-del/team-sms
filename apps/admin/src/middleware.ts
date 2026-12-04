import { NextResponse, type NextRequest } from "next/server";

/** The previewer and direct visits hit "/" — send them into the panel. */
export function middleware(_req: NextRequest) {
  return NextResponse.redirect(new URL("/admin/dashboard", _req.url));
}

export const config = {
  matcher: ["/"],
};
