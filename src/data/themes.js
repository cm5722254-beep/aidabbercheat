import christmasImg from '../assets/themes/christmas.jpg';
import khmerNewYearImg from '../assets/themes/khmer_new_year.jpg';
import waterFestivalImg from '../assets/themes/water_festival.jpg';
import newYearImg from '../assets/themes/new_year.jpg';
import donghuaImg from '../assets/themes/donghua.jpg';
import ancientChinaImg from '../assets/themes/ancient_china.jpg';
import japaneseAnimeImg from '../assets/themes/japanese_anime.jpg';

export const THEME_STYLES = [
  {
    id: 'christmas',
    nameKm: 'បុណ្យណូអែល',
    nameEn: 'Merry Christmas',
    badge: 'Merry Christmas',
    subtitleKm: 'រីករាយបុណ្យណូអែល 2026',
    subtitleEn: 'Holiday Snow & Lights',
    effectLabelKm: 'ព្រិលធ្លាក់ & ភ្លើងណូអែល',
    image: christmasImg,
    swatches: ['#dc2626', '#10b981', '#fbbf24'],
    garland: 'linear-gradient(90deg, #dc2626 0%, #f59e0b 25%, #10b981 50%, #f8fafc 75%, #dc2626 100%)',
  },
  {
    id: 'khmer_new_year',
    nameKm: 'ចូលឆ្នាំខ្មែរ',
    nameEn: 'Khmer New Year',
    badge: 'សួស្តីឆ្នាំថ្មី',
    subtitleKm: 'សួស្តីឆ្នាំថ្មីប្រពៃណីខ្មែរ',
    subtitleEn: 'Angkor Royal Gold',
    effectLabelKm: 'អង្គរវត្ត & ផ្ការំដួលមាស',
    image: khmerNewYearImg,
    swatches: ['#f59e0b', '#d97706', '#dc2626'],
    garland: 'linear-gradient(90deg, #d97706 0%, #fbbf24 30%, #ea580c 60%, #fde047 85%, #d97706 100%)',
  },
  {
    id: 'water_festival',
    nameKm: 'បុណ្យអុំទូក',
    nameEn: 'Water Festival',
    badge: 'បុណ្យអុំទូក',
    subtitleKm: 'អកអំបុក សំពះព្រះខែ',
    subtitleEn: 'Moonlight & Lanterns',
    effectLabelKm: 'ទូកង & ប្រទីបភ្លឺហោះ',
    image: waterFestivalImg,
    swatches: ['#0284c7', '#fbbf24', '#38bdf8'],
    garland: 'linear-gradient(90deg, #0284c7 0%, #38bdf8 30%, #fbbf24 55%, #0ea5e9 80%, #0284c7 100%)',
  },
  {
    id: 'new_year',
    nameKm: 'បុណ្យឆ្លងឆ្នាំ',
    nameEn: 'Happy New Year',
    badge: 'Happy New Year',
    subtitleKm: 'សួស្តីឆ្នាំសកល 2027',
    subtitleEn: 'Fireworks & Gala Gold',
    effectLabelKm: 'កាំជ្រួច & ក្រដាសមាស',
    image: newYearImg,
    swatches: ['#7c3aed', '#fbbf24', '#ec4899'],
    garland: 'linear-gradient(90deg, #7c3aed 0%, #ec4899 30%, #fbbf24 60%, #a855f7 85%, #7c3aed 100%)',
  },
  {
    id: 'japanese_anime',
    nameKm: 'Anime ជប៉ុន',
    nameEn: 'Japanese Anime',
    badge: 'Anime ជប៉ុន',
    subtitleKm: 'ផ្កាសាគូរ៉ា & តូក្យូ Anime',
    subtitleEn: 'Sakura Twilight',
    effectLabelKm: 'ផ្កាសាគូរ៉ារសាត់ & ថ្ងៃលិច',
    image: japaneseAnimeImg,
    swatches: ['#ec4899', '#8b5cf6', '#f59e0b'],
    garland: 'linear-gradient(90deg, #ec4899 0%, #f472b6 30%, #8b5cf6 65%, #f59e0b 100%)',
  },
  {
    id: 'donghua',
    nameKm: 'ដុងហ័រ Anime',
    nameEn: 'Donghua Immortal',
    badge: 'Donghua Qi',
    subtitleKm: 'ពិភពអមតៈ & ក្បាច់គុន',
    subtitleEn: 'Immortal Cultivation Aura',
    effectLabelKm: 'ភ្នំអមតៈ & ពន្លឺធាតុ',
    image: donghuaImg,
    swatches: ['#06b6d4', '#10b981', '#8b5cf6'],
    garland: 'linear-gradient(90deg, #06b6d4 0%, #10b981 35%, #8b5cf6 70%, #22d3ee 100%)',
  },
  {
    id: 'ancient_china',
    nameKm: 'ចិនបុរាណ Wuxia',
    nameEn: 'Ancient Dynasty',
    badge: 'Ancient Wuxia',
    subtitleKm: 'វិមានបុរាណ & ផ្កាប៉េស',
    subtitleEn: 'Imperial Vermilion & Jade',
    effectLabelKm: 'វិមានចិនបុរាណ & ផ្កាប៉េស',
    image: ancientChinaImg,
    swatches: ['#b91c1c', '#f472b6', '#eab308'],
    garland: 'linear-gradient(90deg, #991b1b 0%, #f472b6 35%, #eab308 65%, #dc2626 100%)',
  },
  {
    id: 'pro_studio',
    nameKm: 'Pro Studio ស្អាត',
    nameEn: 'Pro Studio Clean',
    badge: 'Pro Studio',
    subtitleKm: 'រចនាបថស្តង់ដារស្អាត',
    subtitleEn: 'Minimal Desktop Pro',
    effectLabelKm: 'គ្មាន Effect (ស្អាតសុទ្ធ)',
    image: null,
    swatches: ['#4f46e5', '#6366f1', '#10b981'],
    garland: 'linear-gradient(90deg, #4f46e5 0%, #7c3aed 50%, #10b981 100%)',
  },
];

export function getThemeStyle(id) {
  return THEME_STYLES.find((t) => t.id === id) || THEME_STYLES[0];
}
