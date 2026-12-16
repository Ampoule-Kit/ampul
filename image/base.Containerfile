ARG UBUNTU_IMAGE
FROM ${UBUNTU_IMAGE} AS base
ARG APT_SNAPSHOT

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8

COPY image/apt-install.sh /opt/ampul/

# ca-certificates comes from the live archive: the snapshot server only answers over HTTPS. Every
# other package comes from the snapshot in base-image.json.
RUN : "${APT_SNAPSHOT:?The build needs the APT_SNAPSHOT build argument}" \
 && apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && echo "APT::Snapshot \"${APT_SNAPSHOT}\";" >/etc/apt/apt.conf.d/50ampul-snapshot \
 && /opt/ampul/apt-install.sh \
      bash-completion curl file git jq less openssh-client procps socat stow \
      sudo tzdata unzip wget xz-utils

COPY image/install-helpers.sh image/module-downloads.sh image/install-module.sh image/create-user.sh /opt/ampul/
