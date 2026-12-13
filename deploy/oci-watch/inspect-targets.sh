#!/usr/bin/env bash
# Run in Oracle Cloud Shell. Copy stdout directly into OCI_INSPECT_TARGETS.
set +x
set -euo pipefail
mumbai() { oci "$@" --region ap-mumbai-1 --output json; }

root=$(mumbai iam availability-domain list | jq -er '.data[0]."compartment-id"')
child=$(mumbai iam compartment list --compartment-id "$root" --all |
  jq -er '[.data[] | select(.name=="SocraticBootstrap" and ."lifecycle-state"=="ACTIVE")] |
    if length==1 then .[0].id else error("Check compartment") end')
net=$(mumbai network subnet list --compartment-id "$child" --all |
  jq -er '[.data[] | select(."display-name"=="SocraticPrivateSubnet" and
    ."lifecycle-state"=="AVAILABLE" and ."prohibit-public-ip-on-vnic"==true and ."cidr-block"=="10.0.1.0/24")] |
    if length==1 then .[0].id else error("Check private subnet") end')
image=$(mumbai compute image list --compartment-id "$child" --all --shape VM.Standard.A1.Flex |
  jq -er '[.data[] | select(."display-name"=="Canonical-Ubuntu-24.04-aarch64-2026.11.05-0" and
    ."lifecycle-state"=="AVAILABLE" and ."compartment-id"==null)] |
    if length==1 then .[0].id else error("Check Ubuntu build") end')
[[ $child == ocid1.compartment.oc1..* && $net == ocid1.subnet.oc1.ap-mumbai-1.* && $image == ocid1.image.oc1.ap-mumbai-1.* ]]
jq -cn --arg compartment "$child" --arg subnet "$net" --arg image "$image" '{compartment:$compartment,subnet:$subnet,image:$image}'
