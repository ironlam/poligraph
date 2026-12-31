import { describe, expect, it } from "vitest";
import {
  commonsFilenameFromUrl,
  commonsPageUrl,
  creditColumns,
  creditForPhoto,
  creditsFromImageInfo,
  htmlToText,
  parseCommonsCredit,
} from "../commons-credit";
import { cleanAuthor } from "../commons-credit";

const THUMB =
  "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f4/Jean_Dupont_%282024%29.jpg/500px-Jean_Dupont_%282024%29.jpg";
const ORIGINAL = "https://upload.wikimedia.org/wikipedia/commons/f/f4/Jean_Dupont_%282024%29.jpg";
const FILE = "Jean_Dupont_(2024).jpg";
const PAGE = "https://commons.wikimedia.org/wiki/File:Jean_Dupont_(2024).jpg";

describe("commonsFilenameFromUrl", () => {
  it("reads the filename of a thumbnail and of an original", () => {
    expect(commonsFilenameFromUrl(THUMB)).toBe(FILE);
    expect(commonsFilenameFromUrl(ORIGINAL)).toBe(FILE);
  });

  it("refuses anything that is not a Commons upload", () => {
    expect(commonsFilenameFromUrl(null)).toBeNull();
    expect(commonsFilenameFromUrl("https://www.senat.fr/senimg/x.jpg")).toBeNull();
    expect(
      commonsFilenameFromUrl(
        "https://evil.example/upload.wikimedia.org/wikipedia/commons/a/ab/x.jpg"
      )
    ).toBeNull();
    expect(
      commonsFilenameFromUrl("https://upload.wikimedia.org/wikipedia/fr/a/ab/Local.jpg")
    ).toBeNull();
  });
});

describe("commonsPageUrl", () => {
  it("links the file page, underscored", () => {
    expect(commonsPageUrl("Jean Dupont (2024).jpg")).toBe(PAGE);
  });
});

describe("htmlToText", () => {
  it("drops tags and decodes entities, never keeps markup", () => {
    expect(htmlToText('<a href="//commons.wikimedia.org/wiki/User:X">Jean &amp; Marie</a>')).toBe(
      "Jean & Marie"
    );
    expect(htmlToText("&lt;script&gt;alert(1)&lt;/script&gt;")).toBe("scriptalert(1)/script");
    expect(htmlToText("Caf&#233; &#x2014;  ici")).toBe("Café — ici");
  });

  it("bounds the length", () => {
    expect(htmlToText("a".repeat(500)).length).toBe(200);
  });
});

describe("parseCommonsCredit", () => {
  it("takes the author, the licence and the file page", () => {
    expect(
      parseCommonsCredit(
        {
          Artist: { value: '<a href="https://example.org">Jean Photographe</a>' },
          LicenseShortName: { value: "CC BY-SA 4.0" },
          LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0" },
        },
        FILE
      )
    ).toEqual({
      author: "Jean Photographe",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
      pageUrl: PAGE,
    });
  });

  it("prefers the attribution the author asked for", () => {
    const credit = parseCommonsCredit(
      {
        Artist: { value: "JP" },
        Attribution: { value: "Photo : Jean Photographe / Assemblée" },
        LicenseShortName: { value: "CC BY 3.0" },
      },
      FILE
    );
    expect(credit?.author).toBe("Photo : Jean Photographe / Assemblée");
    expect(credit?.licenseUrl).toBeNull();
  });

  it("gives no credit without a licence name, and no non-https licence link", () => {
    expect(parseCommonsCredit({ Artist: { value: "X" } }, FILE)).toBeNull();
    expect(
      parseCommonsCredit(
        { LicenseShortName: { value: "CC0" }, LicenseUrl: { value: "javascript:alert(1)" } },
        FILE
      )?.licenseUrl
    ).toBeNull();
  });
});

describe("creditsFromImageInfo", () => {
  it("maps normalized titles back to the filename asked, and skips missing files", () => {
    const credits = creditsFromImageInfo(
      {
        query: {
          normalized: [{ from: "File:jean.jpg", to: "File:Jean.jpg" }],
          pages: [
            {
              title: "File:Jean.jpg",
              imageinfo: [{ extmetadata: { LicenseShortName: { value: "CC BY 4.0" } } }],
            },
            { title: "File:Absent.jpg", missing: true },
          ],
        },
      },
      ["jean.jpg", "Absent.jpg"]
    );
    expect([...credits.keys()]).toEqual(["jean.jpg"]);
  });
});

describe("creditForPhoto", () => {
  const stored = {
    photoUrl: THUMB,
    photoAuthor: "Jean Photographe",
    photoLicense: "CC BY-SA 4.0",
    photoLicenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    photoPageUrl: PAGE,
  };

  it("shows the credit of the file the profile shows", () => {
    expect(creditForPhoto(stored)?.license).toBe("CC BY-SA 4.0");
  });

  it("hides a credit left over from a replaced photo", () => {
    expect(
      creditForPhoto({ ...stored, photoUrl: "https://abc.public.blob.vercel-storage.com/x.jpg" })
    ).toBeNull();
    // Remplacée par un portrait officiel : c'est l'institution qui est créditée, plus l'auteur Commons.
    expect(creditForPhoto({ ...stored, photoUrl: "https://www.senat.fr/senimg/x.jpg" })).toEqual({
      author: null,
      license: "© Sénat",
      licenseUrl: null,
      pageUrl: null,
    });
    expect(
      creditForPhoto({
        ...stored,
        photoPageUrl: "https://commons.wikimedia.org/wiki/File:Autre.jpg",
      })
    ).toBeNull();
  });

  it("affiche le crédit d'un portrait transmis par l'équipe, sans page de fichier", () => {
    const team = {
      photoUrl: "https://abc.public.blob.vercel-storage.com/politicians/pol-1-Xy7",
      photoSource: "equipe-campagne",
      photoAuthor: "Delphine Herbin",
      photoLicense: "avec l'accord de l'équipe",
      photoLicenseUrl: null,
      photoPageUrl: null,
    };
    expect(creditForPhoto(team)).toEqual({
      author: "Delphine Herbin",
      license: "avec l'accord de l'équipe",
      licenseUrl: null,
      pageUrl: null,
    });
    expect(creditForPhoto({ ...team, photoAuthor: null })).toBeNull();
    // Le même crédit sans la source « équipe » n'est pas un crédit Commons : rien n'est affiché.
    expect(creditForPhoto({ ...team, photoSource: "manual" })).toBeNull();
  });

  it("clears the columns when there is no credit", () => {
    expect(creditColumns(null)).toEqual({
      photoAuthor: null,
      photoLicense: null,
      photoLicenseUrl: null,
      photoPageUrl: null,
    });
  });
});

describe("cleanAuthor", () => {
  it("garde une seule fois un auteur répété par Commons", () => {
    expect(cleanAuthor("Unknown author Unknown author")).toBe("auteur inconnu");
    expect(cleanAuthor("Unknown Unknown")).toBe("auteur inconnu");
    expect(cleanAuthor("Jean Dupont Jean Dupont")).toBe("Jean Dupont");
  });

  it("traduit un auteur inconnu pris dans un crédit plus long", () => {
    expect(cleanAuthor("Anonymous Unknown author")).toBe("auteur inconnu");
    expect(cleanAuthor("Anonymous Unknown author (Keystone France)")).toBe(
      "auteur inconnu (Keystone France)"
    );
    expect(cleanAuthor("a.jpg : Unknown author Unknown author derivative work: Agamitsudo")).toBe(
      "a.jpg : auteur inconnu derivative work: Agamitsudo"
    );
    expect(cleanAuthor("unknown, image comes from the National Archives")).toBe(
      "auteur inconnu, image comes from the National Archives"
    );
  });

  it("laisse un nom ordinaire tel quel", () => {
    expect(cleanAuthor("Rob Mieremet / Anefo")).toBe("Rob Mieremet / Anefo");
    expect(cleanAuthor("Jean Jean")).toBe("Jean Jean");
    expect(cleanAuthor("Marie Claire Dupont")).toBe("Marie Claire Dupont");
    expect(cleanAuthor(null)).toBeNull();
  });
});
