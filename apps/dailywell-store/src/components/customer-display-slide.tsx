import Image from 'next/image';

export const CUSTOMER_SLIDE_FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=1200&q=80';

type CustomerDisplaySlideProps = {
  slide: {
    image_url: string;
    badge: string;
    price_tag: string;
    title: string;
    subtitle: string;
  };
  className?: string;
  sizes: string;
};

export function CustomerDisplaySlide({ slide, className = '', sizes }: CustomerDisplaySlideProps) {
  return (
    <article className={`relative flex flex-col justify-between overflow-hidden rounded-2xl bg-neutral-900 text-white ${className}`}>
      <Image key={slide.image_url} src={slide.image_url || CUSTOMER_SLIDE_FALLBACK_IMAGE} alt="" fill sizes={sizes} unoptimized onError={(event) => {
        if (!event.currentTarget.dataset.fallback) {
          event.currentTarget.dataset.fallback = 'true';
          event.currentTarget.src = CUSTOMER_SLIDE_FALLBACK_IMAGE;
        } else {
          event.currentTarget.style.visibility = 'hidden';
        }
      }} className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/45" />
      <div className="relative z-10 flex justify-between gap-2 p-4"><span className="rounded-full border border-white/25 bg-black/45 px-3 py-1 text-xs font-bold">{slide.badge}</span><span className="rounded-full bg-black/55 px-3 py-1 text-xs font-bold">{slide.price_tag}</span></div>
      <div className="relative z-10 space-y-1 p-4"><h3 className="text-lg font-bold">{slide.title}</h3><p className="text-xs text-white/90">{slide.subtitle}</p></div>
    </article>
  );
}
