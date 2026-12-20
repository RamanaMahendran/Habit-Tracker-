import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./grove-refresh.css";
import "./grove-sidebar.css";
export const viewport: Viewport = {
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};
export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  icons: { icon: "/favicon.svg", apple: "/icon-192.png" },
  title: "Habit Grove · Personal planner",
  description: "Plan your habits, check in and follow your progress.",
};
const themeScript =
  'try{var t=localStorage.getItem("habit-grove-theme");if(t==="oat"||t==="midnight")document.documentElement.dataset.theme=t}catch(e){}';
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="midnight" suppressHydrationWarning>
      <head>
        {/* Applies the saved colour theme before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
