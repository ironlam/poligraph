import { describe, expect, it } from "vitest";
import {
  MAX_TEAM_PHOTO_BYTES,
  checkTeamPhoto,
  teamCreditColumns,
  teamPhotoFieldsSchema,
} from "../team-photo";

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4096)]);
const GIF = Buffer.concat([Buffer.from("GIF89a", "latin1"), Buffer.alloc(4096)]);

describe("checkTeamPhoto", () => {
  it("accepte une photo JPEG assez large", () => {
    expect(checkTeamPhoto(JPEG, 800)).toEqual({ ok: true, contentType: "image/jpeg" });
  });

  it("refuse un GIF, une page web, une photo trop petite ou trop lourde", () => {
    expect(checkTeamPhoto(GIF, 800).ok).toBe(false);
    expect(checkTeamPhoto(Buffer.from("<html>".padEnd(4096)), 800).ok).toBe(false);
    expect(checkTeamPhoto(JPEG, 300).ok).toBe(false);
    expect(checkTeamPhoto(JPEG, undefined).ok).toBe(false);
    expect(checkTeamPhoto(Buffer.alloc(MAX_TEAM_PHOTO_BYTES + 1, 0xff), 800).ok).toBe(false);
  });
});

describe("teamPhotoFieldsSchema", () => {
  const valid = {
    photographer: " Delphine Herbin ",
    agreementDate: "2026-12-30",
    agreementReference: "Courriel de contact@exemple.fr du 30/12/2026",
  };

  it("accepte un accord daté du passé et nettoie les espaces", () => {
    const parsed = teamPhotoFieldsSchema.parse(valid);
    expect(parsed.photographer).toBe("Delphine Herbin");
  });

  it("refuse un accord daté du futur, une date illisible ou un champ en trop", () => {
    expect(teamPhotoFieldsSchema.safeParse({ ...valid, agreementDate: "2999-01-01" }).success).toBe(
      false
    );
    expect(teamPhotoFieldsSchema.safeParse({ ...valid, agreementDate: "2026-13-45" }).success).toBe(
      false
    );
    expect(teamPhotoFieldsSchema.safeParse({ ...valid, extra: "x" }).success).toBe(false);
    expect(teamPhotoFieldsSchema.safeParse({ ...valid, photographer: null }).success).toBe(false);
  });
});

describe("teamCreditColumns", () => {
  it("crédite le photographe, sans licence ni page de fichier", () => {
    expect(teamCreditColumns("Delphine Herbin")).toEqual({
      photoAuthor: "Delphine Herbin",
      photoLicense: "avec l'accord de l'équipe",
      photoLicenseUrl: null,
      photoPageUrl: null,
    });
  });
});
