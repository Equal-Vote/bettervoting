import type { TransferProgressEvent } from '@azure/core-rest-pipeline';

export default class BlobService {
  public uploaded: { containerName: string; blobName: string; contentType?: string; buffer: Buffer }[];

  constructor() {
    this.uploaded = [];
  }

  getBlobUrl = (containerName: string, blobName: string): string => `https://mock.blob/${containerName}/${blobName}`;

  uploadBufferToBlob = async (
    containerName: string,
    blobName: string,
    buffer: Buffer,
    contentType?: string,
    _onProgress?: (progress: TransferProgressEvent) => void,
  ) => {
    this.uploaded.push({ containerName, blobName, contentType, buffer });
    return this.getBlobUrl(containerName, blobName);
  }

  clear = () => {
    this.uploaded = [];
  }
}
