import { describe, expect, it } from "vitest";
import { institutionCreditFor } from "../institution-credit";
import { creditForPhoto } from "../commons-credit";

describe("institutionCreditFor", () => {
  it.each([
    [
      "https://www.assemblee-nationale.fr/dyn/static/tribun/17/photos/793218.jpg",
      "© Assemblée nationale",
    ],
    ["https://www.nosdeputes.fr/depute/photo/claude-greff/120", "© Assemblée nationale"],
    ["https://www.senat.fr/senimg/martin_jean01001x.jpg", "© Sénat"],
    [
      "https://www.europarl.europa.eu/mepphoto/124740.jpg",
      "© Union européenne, source : Parlement européen",
    ],
    ["https://www.hatvp.fr/livraison/photos_gouvernement/berge-aurore.jpg", "source : HATVP"],
  ])("crédite %s", (url, credit) => {
    expect(institutionCreditFor(url)).toBe(credit);
  });

  it("ne crédite ni une autre adresse ni un hôte qui imite une institution", () => {
    expect(institutionCreditFor(null)).toBeNull();
    expect(
      institutionCreditFor("https://abc.public.blob.vercel-storage.com/politicians/x")
    ).toBeNull();
    expect(institutionCreditFor("https://senat.fr.evil.example/x.jpg")).toBeNull();
    expect(institutionCreditFor("https://evil.example/?u=www.senat.fr")).toBeNull();
  });
});

describe("creditForPhoto : portrait officiel", () => {
  it("affiche l'institution, sans lien, quelles que soient les colonnes de crédit", () => {
    expect(
      creditForPhoto({
        photoUrl: "https://www.senat.fr/senimg/martin_jean01001x.jpg",
        photoSource: "senat",
        photoAuthor: null,
        photoLicense: null,
        photoLicenseUrl: null,
        photoPageUrl: null,
      })
    ).toEqual({ author: null, license: "© Sénat", licenseUrl: null, pageUrl: null });
  });
});
