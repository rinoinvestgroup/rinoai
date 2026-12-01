// SAMPLE data for layout tests only. Every value is a placeholder (1,234,567 / SAMPLE-0000000) and every render
// carries a red "SAMPLE DATA · NOT FOR PUBLISHING" strip. Replace with real listings from rino_be (step 8.3).
import sharp from "sharp";
import type { CreativeCopy, ListingFacts, Lang } from "./types";

/** Plain placeholder "photos": gradients with a label. Not AI, not a picture of any property (rule 4). */
async function placeholderPhoto(n: number, hue: [string, string]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hue[0]}"/><stop offset="1" stop-color="${hue[1]}"/></linearGradient>
    <pattern id="p" width="60" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="60" fill="rgba(255,255,255,0.06)"/></pattern></defs>
    <rect width="1080" height="1350" fill="url(#g)"/><rect width="1080" height="1350" fill="url(#p)"/>
    <text x="540" y="560" font-family="Arial, sans-serif" font-size="64" font-weight="700" fill="rgba(255,255,255,0.55)" text-anchor="middle">SAMPLE PHOTO ${n}</text>
    <text x="540" y="620" font-family="Arial, sans-serif" font-size="30" fill="rgba(255,255,255,0.45)" text-anchor="middle">real listing photo goes here</text></svg>`;
  const png = await sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();
  return `data:image/jpeg;base64,${png.toString("base64")}`;
}

const HUES: [string, string][] = [["#3b5b7e", "#1a2c44"], ["#7a6a4f", "#2f3a4a"], ["#4f6d6a", "#1d2b3a"], ["#6b5a7a", "#1f2840"], ["#80705a", "#33404f"], ["#4a6480", "#22324a"]];

export async function sampleListings(): Promise<{ dubai: ListingFacts; spain: ListingFacts; dubaiNoPermit: ListingFacts }> {
  const photos = await Promise.all(HUES.map((h, i) => placeholderPhoto(i + 1, h)));
  const dubai: ListingFacts = {
    id: "sample:dubai-1", market: "dubai", title: "Sample 2-bedroom apartment", area: "Dubai Marina", type: "apartment",
    bedrooms: "2", sizeSqft: 1234, sizeSqm: null, price: 1234567, currency: "AED", handover: "Q4 2027", paymentPlan: "60/40",
    photos, permitNumber: "SAMPLE-0000000", permitQrUrl: null, sample: true,
  };
  const spain: ListingFacts = {
    id: "sample:spain-1", market: "spain", title: "Sample 3-bedroom villa", area: "Marbella", type: "villa",
    bedrooms: "3", sizeSqft: null, sizeSqm: 123, price: 456789, currency: "EUR", handover: null, paymentPlan: null,
    photos: [...photos].reverse(), permitNumber: null, permitQrUrl: null, sample: true,
  };
  return { dubai, spain, dubaiNoPermit: { ...dubai, id: "sample:dubai-2", permitNumber: null } };
}

/** Sample copy per language. Arabic must be checked by a native speaker before any real use. */
export const SAMPLE_COPY: Record<string, Record<Lang, CreativeCopy>> = {
  heroDubai: {
    en: { headline: "Two-bedroom apartment in Dubai Marina" },
    ar: { headline: "شقة من غرفتي نوم في دبي مارينا" },
  },
  heroSpain: {
    en: { headline: "Three-bedroom villa in Marbella" },
    ar: { headline: "فيلا من ثلاث غرف نوم في ماربيا" },
  },
  insight: {
    en: { headline: "Sample metric label", bigNumber: "00.0%", takeaway: "Sample takeaway: one sentence on what this number means for buyers.", source: "SAMPLE · real figures must name their source" },
    ar: { headline: "اسم المؤشر (نموذج)", bigNumber: "00.0%", takeaway: "خلاصة تجريبية: جملة واحدة توضح ما يعنيه هذا الرقم للمشترين.", source: "نموذج · يجب ذكر مصدر الأرقام الحقيقية" },
  },
  tip: {
    en: { headline: "Spain buyer tip", quote: "Visit the area at different times of day before you choose your home.", attribution: "Rino Spain Business team" },
    ar: { headline: "نصيحة للمشترين في إسبانيا", quote: "زر المنطقة في أوقات مختلفة من اليوم قبل أن تختار منزلك.", attribution: "فريق Rino للأعمال في إسبانيا" },
  },
  tipList: {
    en: { headline: "3 things to know before opening a company in Spain", points: ["[Point 1 from spain-business-formation.md]", "[Point 2 from the same file]", "[Point 3 from the same file]"] },
    ar: { headline: "3 أمور يجب معرفتها قبل تأسيس شركة في إسبانيا", points: ["[النقطة 1 من ملف المعرفة]", "[النقطة 2 من ملف المعرفة]", "[النقطة 3 من ملف المعرفة]"] },
  },
  story: {
    en: { headline: "Two-bedroom apartment in Dubai Marina", subline: "Swipe up or message us to book a viewing" },
    ar: { headline: "شقة من غرفتي نوم في دبي مارينا", subline: "راسلنا لحجز موعد للمعاينة" },
  },
  greeting: {
    en: { subline: "2 December", headline: "Happy Eid Al Etihad", takeaway: "From all of us at Rino Invest Group" },
    ar: { subline: "2 ديسمبر", headline: "عيد اتحاد سعيد", takeaway: "من فريق Rino Invest Group" },
  },
};
