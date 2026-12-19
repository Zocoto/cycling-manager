import type { CxKit, CxRider } from "@/lib/game/cyclocross-types";

export function cxKitSource(path?: string) {
  // Match the catalogue's local, versioned WebPs. Never fetch an arbitrary
  // image URL from a race snapshot or derive a path from a team name.
  const source = path?.trim();
  if (!source || !/^\/images\/sponsors\/[a-z0-9-]+\/(?:jersey-(?:classic|modern|bold)|logo)(?:-v[0-9]+)?\.(?:webp|png|svg)(?:\?[^#]*)?$/.test(source)) return;
  return source.includes("/jersey-")
    ? source.split("?")[0].replace("/sponsors/", "/sponsor-mini/")
    : source;
}

export function cxFallbackKit(rider: Pick<CxRider, "teamId" | "color">): CxKit {
  // Give fictional teams a consistent identity without assigning real brands.
  const index = Number(rider.teamId.at(-1)) || 0;
  return {
    primaryColor: rider.color,
    secondaryColor: ["#ffda78", "#fff4d8", "#102841", "#f7e7c2", "#2b251e"][index % 5],
    accentColor: ["#fcf9e1", "#172939", "#fbde78", "#ed7148", "#fbf5da"][index % 5],
    pattern: (["chevron", "hoops", "diagonal", "shoulders", "split"] as const)[index % 5],
  };
}

type Surface = CanvasRenderingContext2D;
function surface(w: number, h: number) {
  const tile = document.createElement("canvas");
  tile.width = w;
  tile.height = h;
  return tile.getContext("2d")!;
}

// A normalized front view for all amateur designs. The same panel is also
// the fallback for a sponsored team while its official artwork is loading.
function fabric(ctx: Surface, kit: CxKit) {
  const { primaryColor: base, secondaryColor: panel, accentColor: trim } = kit;
  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const band = (color: string, width: number, path: string) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke(new Path2D(path));
  };
  rect(base, 0, 0, 100, 140);
  switch (kit.pattern) {
    case "classic": rect(panel, 28, 0, 44, 140); rect(trim, 42, 0, 16, 140); break;
    case "diagonal": band(panel, 48, "M-10 115L110 0"); band(trim, 14, "M-10 115L110 0"); break;
    case "hoops": rect(panel, 0, 42, 100, 60); rect(trim, 0, 63, 100, 18); break;
    case "split": rect(panel, 50, 0, 50, 140); rect(trim, 42, 0, 16, 140); break;
    case "vertical": rect(panel, 13, 0, 24, 140); rect(panel, 63, 0, 24, 140); rect(trim, 45, 0, 10, 140); break;
    case "chevron": band(panel, 34, "M-25 13L50 77L125 13"); band(trim, 11, "M-25 13L50 77L125 13"); break;
    case "quarters": rect(panel, 0, 0, 50, 70); rect(panel, 50, 70, 50, 70); rect(trim, 0, 66, 100, 8); break;
    case "cross":
      for (const [color, w] of [[panel, 30], [trim, 12]] as const) {
        rect(color, 40 - w / 2, 0, w, 140); rect(color, 0, 56 - w / 2, 100, w);
      }
      break;
    case "shoulders": rect(panel, 0, 0, 100, 40); rect(trim, 0, 40, 100, 11); break;
    case "checkerboard":
      for (let y = 0; y < 6; y++) for (let x = y % 2; x < 4; x += 2) rect(panel, x * 25, y * 25, 25, 25);
      rect(trim, 0, 60, 100, 17);
      break;
    case "wave": band(panel, 50, "M-10 90Q60 102 110 16"); band(trim, 14, "M-10 90Q60 102 110 16"); break;
    case "pinstripes":
      for (let x = 5; x < 100; x += 18) rect(panel, x, 0, 5, 140);
      rect(trim, 0, 58, 100, 15);
  }
}

function logo(ctx: Surface, img: HTMLImageElement | undefined, width: number, height: number) {
  if (!img) return;
  const scale = Math.min(width / img.naturalWidth, height / img.naturalHeight);
  const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
}

function partnerMark(ctx: Surface, partner: NonNullable<CxKit["partner"]>, img?: HTMLImageElement) {
  const p = partner.placement;
  ctx.save();
  // Project the front placement onto the visible side of the rider.
  ctx.translate(Math.max(28, Math.min(72, (p.xPercent - 22) / 0.56)),
    Math.max(26, Math.min(115, (p.yPercent - 14) * 1.9)));
  ctx.rotate(p.rotationDegrees * Math.PI / 180);
  const scale = Math.max(0.5, Math.min(1.5, p.scale));
  ctx.scale(scale, scale);
  if (img) {
    if (p.colorMode === "white") ctx.filter = "brightness(0) invert(1)";
    if (p.colorMode === "black") ctx.filter = "brightness(0)";
    logo(ctx, img, 64, 30);
  } else {
    ctx.fillStyle = partner.primaryColor;
    ctx.fillRect(-28, -11, 56, 22);
    ctx.font = "900 17px system-ui";
    ctx.textAlign = "center";
    ctx.fillStyle = partner.accentColor;
    ctx.fillText(partner.name, 0, 6, 51);
  }
  ctx.restore();
}

function shade(ctx: Surface, width: number, height: number, side = false) {
  const gradient = ctx.createLinearGradient(0, 0, side ? 0 : width, side ? height : 0);
  gradient.addColorStop(0, "#14203566");
  gradient.addColorStop(0.33, "#ffffff18");
  gradient.addColorStop(0.6, "#ffffff00");
  gradient.addColorStop(1, "#07141e70");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

// Bake three tiny pieces once per team. The thigh and sleeve move
// independently of the torso. No image decoding, cropping or masking per frame.
export function makeCxKit(kit: CxKit, shirt?: HTMLImageElement, brand?: HTMLImageElement, partner?: HTMLImageElement) {
  const body = surface(100, 140);
  body.clip(new Path2D("M4 35Q8 10 54 2Q85 0 98 30L96 72Q81 96 87 134L4 139Q-5 80 4 35Z"));
  fabric(body, kit);
  if (shirt) {
    body.drawImage(shirt, shirt.naturalWidth * 0.235, shirt.naturalHeight * 0.14,
      shirt.naturalWidth * 0.53, shirt.naturalHeight * 0.73, 0, 0, 100, 140);
  }
  if (kit.partner) partnerMark(body, kit.partner, partner);
  shade(body, 100, 140);

  const arm = surface(56, 74);
  arm.clip(new Path2D("M1 27Q1 1 27 1Q55 0 55 27L52 74H5Z"));
  arm.fillStyle = kit.primaryColor;
  arm.fillRect(0, 0, 56, 74);
  if (shirt) {
    arm.drawImage(shirt, shirt.naturalWidth * 0.815, shirt.naturalHeight * 0.20,
      shirt.naturalWidth * 0.10, shirt.naturalHeight * 0.29, 0, 0, 56, 74);
  } else {
    arm.fillStyle = kit.secondaryColor;
    arm.fillRect(0, 41, 56, 21);
  }
  arm.fillStyle = kit.accentColor;
  arm.fillRect(0, 64, 56, 10);
  shade(arm, 56, 74);

  const shorts = surface(112, 54);
  shorts.clip(new Path2D("M0 26Q1 1 29 1L112 5V48L24 53Q0 53 0 26Z"));
  shorts.fillStyle = "#182331";
  shorts.fillRect(0, 0, 112, 54);
  shorts.fillStyle = kit.primaryColor;
  shorts.fill(new Path2D("M0 0H112V11L26 32H0Z"));
  shorts.fillStyle = kit.secondaryColor;
  shorts.fillRect(87, 0, 17, 54);
  shorts.fillStyle = kit.accentColor;
  shorts.fillRect(105, 0, 7, 54);
  if (brand) {
    shorts.save();
    shorts.translate(46, 26);
    logo(shorts, brand, 70, 33);
    shorts.restore();
  }
  shade(shorts, 112, 54, true);
  return { body: body.canvas, arm: arm.canvas, shorts: shorts.canvas, colors: kit };
}

export type CxKitArt = ReturnType<typeof makeCxKit>;

export function cxKitImages(kit: CxKit, images: Map<string, Promise<HTMLImageElement | undefined>>) {
  return [kit.imagePath, kit.logoPath, kit.partner?.logoPath].map(path => {
    const source = cxKitSource(path);
    if (!source) return undefined;
    let pending = images.get(source);
    if (!pending) {
      pending = new Promise(resolve => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => resolve(undefined);
        image.src = source;
      });
      images.set(source, pending);
    }
    return pending;
  });
}
