import { describe, expect, it } from "vitest";
import { checkGymProximity, distanceMeters, gpsProofLabel, isPhotoImported, photoProofLabel } from "./verification";

describe("vérification optionnelle GPS et photo", () => {
  const gym = { lat: 48.8484, lng: 2.3958 };

  it("calcule la distance en mètres et contrôle le rayon de 150 m autour de la salle", () => {
    expect(distanceMeters(gym, gym)).toBe(0);
    // ~55 m au nord
    expect(checkGymProximity({ lat: 48.8489, lng: 2.3958 }, gym, 150)).toBe("a_la_salle");
    // ~400 m plus loin
    expect(checkGymProximity({ lat: 48.852, lng: 2.3958 }, gym, 150)).toBe("hors_zone");
  });

  it("distingue une photo prise sur le moment d'une photo importée de la galerie", () => {
    const now = 1_700_000_000_000;
    expect(isPhotoImported(now - 30_000, now)).toBe(false);
    expect(isPhotoImported(now - 300_000, now)).toBe(true);
  });

  it("formate les libellés de preuve GPS et photo", () => {
    expect(gpsProofLabel("a_la_salle")).toBe("à la salle (GPS)");
    expect(gpsProofLabel("hors_zone")).toBe("hors zone (validée sans preuve GPS)");
    expect(gpsProofLabel(undefined)).toBeNull();
    expect(photoProofLabel({ takenAt: "2026-11-09T20:30", imported: false })).toBe("photo prise sur place");
    expect(photoProofLabel({ takenAt: "2026-11-09T20:30", imported: true })).toBe("photo importée");
  });
});
