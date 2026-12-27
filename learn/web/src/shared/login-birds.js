/* Decorative birds around the login card: [species id, Latin name]. The
 * layout around them is per client; the set and the mirroring are shared. */

export const LOGIN_BIRDS = {
  top: [
    ["upupa-epops", "Upupa epops"],
    ["merops-apiaster", "Merops apiaster"],
    ["halcyon-smyrnensis", "Halcyon smyrnensis"],
    ["alcedo-atthis", "Alcedo atthis"],
  ],
  left: [
    ["coracias-garrulus", "Coracias garrulus"],
    ["athene-noctua", "Athene noctua"],
    ["alectoris-chukar", "Alectoris chukar"],
  ],
  right: [
    ["pycnonotus-xanthopygos", "Pycnonotus xanthopygos"],
    ["motacilla-alba", "Motacilla alba"],
    ["turdus-merula", "Turdus merula"],
  ],
  bottom: [
    ["passer-domesticus", "Passer domesticus"],
    ["acridotheres-tristis", "Acridotheres tristis"],
    ["ceryle-rudis", "Ceryle rudis"],
    ["egretta-garzetta", "Egretta garzetta"],
  ],
};

/* Mirrored in the browser for the login composition. This is a display
 * transform, not a new image; the attribution lists it as a change. */
export const LOGIN_BIRDS_MIRRORED = new Set([
  "coracias-garrulus",
  "athene-noctua",
  "alectoris-chukar",
  "upupa-epops",
  "merops-apiaster",
  "passer-domesticus",
  "acridotheres-tristis",
]);
