import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import Nav from "@/components/Nav";

const archivo = Archivo({
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
  variable: "--font-archivo",
});

export const metadata: Metadata = {
  title: "Flatmates",
  description: "Live with people who live like you.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className="bg-white pb-24 text-black antialiased">
        {children}
        <Nav />
      </body>
    </html>
  );
}
