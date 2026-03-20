import axios from "axios";

export interface GarmentData {
  name: string;
  category: "top" | "bottom" | "dress" | "outer" | "accessory";
  brand_id?: string;
  description?: string;
}

export interface GarmentStatus {
  id: string;
  asset_status: "pending" | "processing" | "ready" | "failed";
  model_url: string | null;
  error_message?: string;
}

export interface AvatarGenerationResponse {
  avatar_url: string;
  status: string;
  method: string;
}

/**
 * EverClient provides methods to interact with the e-ver backend API.
 */
export class EverClient {
  private baseUrl: string;

  constructor(baseUrl: string = "http://localhost:8080/api/v1") {
    this.baseUrl = baseUrl;
  }

  /**
   * Generates a rigged 3D avatar from a full-body photo.
   */
  async generateAvatar(photo: Blob): Promise<AvatarGenerationResponse> {
    const formData = new FormData();
    formData.append("photo", photo, "avatar_capture.png");

    const response = await axios.post(`${this.baseUrl}/body-avatars/generate`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return response.data;
  }

  /**
   * Registers a new garment in the catalog.
   */
  async registerGarment(data: GarmentData): Promise<{ id: string }> {
    const response = await axios.post(`${this.baseUrl}/garments`, data);
    return response.data;
  }

  /**
   * Uploads an image for a specific garment.
   */
  async uploadGarmentImage(garmentId: string, photo: Blob, type: "front" | "back"): Promise<void> {
    const formData = new FormData();
    formData.append("files[]", photo, `${type}_image.png`);
    formData.append("image_type", type);

    await axios.post(`${this.baseUrl}/garments/${garmentId}/images`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  }

  /**
   * Triggers the 3D generation process for a garment.
   */
  async generateGarment3D(garmentId: string, dimensions?: any): Promise<void> {
    await axios.post(`${this.baseUrl}/garments/${garmentId}/generate-3d`, {
      include_measurements: !!dimensions,
      target_fit_types: ["regular"],
      ...dimensions,
    });
  }

  /**
   * Fetches the current status and model URL of a garment.
   */
  async getGarmentStatus(garmentId: string): Promise<GarmentStatus> {
    const response = await axios.get(`${this.baseUrl}/garments/${garmentId}`);
    return response.data;
  }
}
