import crypto from "node:crypto";
import { requireAuth } from "@/lib/auth-guard";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { updateUserProfile } from "@/lib/user-store";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const MAX_AVATAR_BYTES = 3 * 1024 * 1024; // 3 MB

function buildTransformedAvatarUrl(secureUrl: string): string {
  // Insert automatic square face-crop & optimization into Cloudinary delivery URL
  const marker = "/image/upload/";
  const idx = secureUrl.indexOf(marker);
  if (idx === -1) return secureUrl;
  return (
    secureUrl.slice(0, idx + marker.length) +
    "c_fill,g_face,w_256,h_256,q_auto,f_auto/" +
    secureUrl.slice(idx + marker.length)
  );
}

export async function POST(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const auth = await requireAuth();
  if (!auth.user) return auth.response;

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET?.trim();

  if (!cloudName || (!uploadPreset && (!apiKey || !apiSecret))) {
    return noStoreJson(
      {
        error:
          "Cloudinary is not configured yet. Set CLOUDINARY_CLOUD_NAME and either CLOUDINARY_UPLOAD_PRESET or CLOUDINARY_API_KEY + CLOUDINARY_API_SECRET.",
      },
      { status: 503 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return noStoreJson({ error: "Invalid multipart form data." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return noStoreJson({ error: "Please choose an image file." }, { status: 400 });
  }

  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return noStoreJson(
      { error: "Only JPG, PNG, WebP, or GIF images are supported." },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
    return noStoreJson(
      { error: "Avatar image must be smaller than 3 MB." },
      { status: 400 }
    );
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const dataUri = `data:${file.type};base64,${buffer.toString("base64")}`;
    const folder = "scrimm/avatars";

    const cloudForm = new FormData();
    cloudForm.append("file", dataUri);
    cloudForm.append("folder", folder);

    if (apiKey && apiSecret) {
      // Signed upload (recommended & works even without an unsigned preset)
      const timestamp = String(Math.floor(Date.now() / 1000));
      const publicId = `avatar_${auth.user.id}`;
      const paramsToSign = `folder=${folder}&overwrite=true&public_id=${publicId}&timestamp=${timestamp}`;
      const signature = crypto
        .createHash("sha1")
        .update(`${paramsToSign}${apiSecret}`)
        .digest("hex");

      cloudForm.append("api_key", apiKey);
      cloudForm.append("timestamp", timestamp);
      cloudForm.append("public_id", publicId);
      cloudForm.append("overwrite", "true");
      cloudForm.append("signature", signature);
    } else if (uploadPreset) {
      // Unsigned upload preset fallback
      cloudForm.append("upload_preset", uploadPreset);
    }

    const uploadRes = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
      {
        method: "POST",
        body: cloudForm,
      }
    );

    const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
      secure_url?: string;
      error?: { message?: string };
    };

    if (!uploadRes.ok || !uploadJson.secure_url) {
      return noStoreJson(
        {
          error:
            uploadJson.error?.message ||
            "Cloudinary rejected the image upload. Check your Cloudinary settings.",
        },
        { status: 502 }
      );
    }

    const avatarUrl = buildTransformedAvatarUrl(uploadJson.secure_url);
    const updatedUser = await updateUserProfile(auth.user.id, { avatarUrl });
    if (!updatedUser) {
      return noStoreJson({ error: "User not found." }, { status: 404 });
    }

    return noStoreJson({ user: updatedUser, avatarUrl });
  } catch {
    return noStoreJson(
      { error: "Unable to upload avatar image right now. Please try again." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const auth = await requireAuth();
  if (!auth.user) return auth.response;

  const updatedUser = await updateUserProfile(auth.user.id, { avatarUrl: null });
  if (!updatedUser) {
    return noStoreJson({ error: "User not found." }, { status: 404 });
  }

  return noStoreJson({ user: updatedUser, avatarUrl: null });
}
