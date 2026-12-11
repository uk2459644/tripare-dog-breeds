import {
  CachesDirectoryPath,
  downloadFile,
  exists,
  mkdir,
  unlink,
} from '@dr.pogodin/react-native-fs';
import type { FsAdapter } from './imageCache';

/** OS cache directory: the OS may purge it under storage pressure, which is the right semantics. */
export function createRnfsAdapter(): FsAdapter {
  const dir = `${CachesDirectoryPath}/dog-images`;
  return {
    dir,
    async ensureDir() {
      await mkdir(dir);
    },
    async download(url, path) {
      const { statusCode, bytesWritten } = await downloadFile({
        fromUrl: url,
        toFile: path,
        connectionTimeout: 10_000,
        readTimeout: 15_000,
      }).promise;
      if (statusCode < 200 || statusCode >= 300) {
        throw new Error(`Image download failed (${statusCode})`);
      }
      return bytesWritten;
    },
    async remove(path) {
      if (await exists(path)) await unlink(path);
    },
  };
}
