ARG UBUNTU_IMAGE
FROM ${UBUNTU_IMAGE} AS base
# A new value builds every layer again, but keeps the download cache, which --no-cache empties.
ARG FRESH_BUILD=
ARG APT_SNAPSHOT

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8

COPY image/apt-install.sh /opt/ampul/

# ca-certificates comes from the live archive: the snapshot server only answers over HTTPS. It is
# in the main component, so only the lists of that are downloaded. Every other package comes from
# the snapshot in base-image.json.
RUN --mount=type=cache,target=/var/cache/ampul \
    : "${APT_SNAPSHOT:?The build needs the APT_SNAPSHOT build argument}" \
 && mkdir /tmp/sources \
 && sed 's/^Components:.*/Components: main/' /etc/apt/sources.list.d/ubuntu.sources >/tmp/sources/main.sources \
 && apt-get update -o Dir::Etc::SourceParts=/tmp/sources \
 && apt-get install -y --no-install-recommends -o Dir::Etc::SourceParts=/tmp/sources ca-certificates \
 && rm -rf /var/lib/apt/lists/* /tmp/sources \
 && echo "APT::Snapshot \"${APT_SNAPSHOT}\";" >/etc/apt/apt.conf.d/50ampul-snapshot \
 && /opt/ampul/apt-install.sh \
      bash-completion curl file git jq less openssh-client procps socat stow \
      sudo tzdata unzip wget xz-utils

COPY image/install-helpers.sh image/module-downloads.sh image/prefetch-downloads.sh \
     image/install-module.sh image/create-user.sh /opt/ampul/
