// The Mumbai GetImage response for this platform build explicitly returned null.
// Compare against the protected target independently of the launch permit.
// Neither null nor NONE is a price or licensing guarantee.
export function matchesInspectedBuild(image, id) {
  return image.id === id && image.compartmentId === null && image.lifecycleState === 'AVAILABLE' &&
    image.displayName === 'Canonical-Ubuntu-24.04-aarch64-2026.11.05-0' &&
    image.operatingSystem === 'Canonical Ubuntu' && image.operatingSystemVersion === '24.04' &&
    image.sizeInMBs === 47694 && image.billableSizeInGBs === 3;
}

export function matchesListing(image, inspectedId) {
  return image.listingType === 'NONE' ||
    (image.listingType === null && typeof inspectedId === 'string' && matchesInspectedBuild(image, inspectedId));
}
