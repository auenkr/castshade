import { creditURL, designs, type Design } from "./catalog.ts";
import { questions } from "./site/questions.ts";

export const site = "https://castshade.auenkr.com";
export type PageInfo = {
  path: string;
  url: string;
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  data: object[];
};
const website = {
  "@type": "WebSite",
  "@id": site + "/#website",
  name: "Castshade",
  url: site + "/",
  inLanguage: "en",
};
const app = {
  "@type": "WebApplication",
  "@id": site + "/#app",
  name: "Castshade",
  alternateName: "Castshade shadow lamp STL generator",
  url: site + "/editor",
  description:
    "Browser tool that turns an image into a 3D-printable shadow lamp and previews the shadow on the wall.",
  applicationCategory: "DesignApplication",
  operatingSystem: "Any",
  browserRequirements: "Requires JavaScript",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  image: site + "/social.jpg",
  featureList: [
    "Convert an image to a wall shadow",
    "Remove the image background",
    "Preview the shadow at 4096 × 4096 pixels",
    "Download seven STL files with assembly instructions",
    "Join the box without screws",
  ],
};
const trail = (...items: [string, string][]) => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({
    "@type": "ListItem",
    position: i + 1,
    name,
    item: site + path,
  })),
});
export const picture = (design: Design) => `/catalog/${design.id}.webp`;
export const pictureAlt = (design: Design) =>
  `Simulated wall shadow: ${design.name}, in a circle of ${design.light === "warm" ? "warm white" : design.light} light around a square lamp`;
const social = {
  image: site + "/social.jpg",
  imageAlt: "Swordsman silhouette cast on a wall by a small square shadow lamp",
};
function page(
  path: string,
  title: string,
  description: string,
  data: object[],
  image = social,
): PageInfo {
  return { path, url: site + path, title, description, data, ...image };
}
function designPage(design: Design) {
  const path = "/catalog/" + design.id;
  return page(
    path,
    `${design.name} Shadow Lamp STL | Castshade`,
    `Free ${design.name} shadow lamp design to 3D print. See the simulated wall shadow, change it in your browser and download the STL files.`,
    [
      website,
      {
        "@type": "CreativeWork",
        "@id": site + path + "#design",
        name: design.name + " shadow lamp",
        description: design.about,
        url: site + path,
        image: site + picture(design),
        isAccessibleForFree: true,
        ...(design.credit && { isBasedOn: creditURL(design.credit.page) }),
      },
      trail(["Home", "/"], ["Catalog", "/catalog"], [design.name, path]),
    ],
    { image: site + picture(design), imageAlt: pictureAlt(design) },
  );
}
export const home = page(
  "/",
  "Shadow Lamp Maker: Turn Any Image into an STL | Castshade",
  "Turn an image into a 3D-printable shadow lamp. Preview the wall shadow, then download seven STL files that click together. Free, and it runs in your browser.",
  [
    website,
    app,
    {
      "@type": "FAQPage",
      mainEntity: questions.map(([name, text]) => ({
        "@type": "Question",
        name,
        acceptedAnswer: { "@type": "Answer", text },
      })),
    },
  ],
);
export const pages = [
  home,
  page(
    "/editor",
    "Shadow Lamp Editor: Image to STL | Castshade",
    "Add an image, adjust its shadow on the wall and export a shadow lamp as seven STL files. Free, with no account and no upload.",
    [website, app, trail(["Home", "/"], ["Editor", "/editor"])],
  ),
  page(
    "/catalog",
    "Shadow Lamp Designs: Free STL Catalog | Castshade",
    `Browse ${designs.length} shadow lamp designs, from Nosferatu and Medusa to dragons and wolves. Open one, change it and download free STL files.`,
    [
      website,
      {
        "@type": "CollectionPage",
        "@id": site + "/catalog#page",
        name: "Shadow lamp designs",
        url: site + "/catalog",
        mainEntity: {
          "@type": "ItemList",
          itemListElement: designs.map((design, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: design.name,
            url: site + "/catalog/" + design.id,
          })),
        },
      },
      trail(["Home", "/"], ["Catalog", "/catalog"]),
    ],
  ),
  ...designs.map(designPage),
];
export const missing = page(
  "/404",
  "Page not found | Castshade",
  "This page does not exist.",
  [website],
);
export function pageFor(pathname: string) {
  const path = pathname.replace(/(.)\/$/, "$1");
  return pages.find((p) => p.path === path) ?? missing;
}
