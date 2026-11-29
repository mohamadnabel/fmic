import Image from "next/image";

export default function CompanyLogo({ className = "" }: { className?: string }) {
  return <Image src="/fmic.jpg" width={579} height={218} alt="FMIC"
    className={`fmic-company-logo ${className}`} unoptimized />;
}
