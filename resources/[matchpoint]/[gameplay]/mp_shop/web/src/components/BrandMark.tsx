import { useBrand } from '../core/brand';

export function BrandMark({ className }: { className?: string }) {
  const brand = useBrand();
  if (!brand.enabled || !brand.logo) return null;
  return <img className={className} src={brand.logo} alt="" draggable={false} />;
}
