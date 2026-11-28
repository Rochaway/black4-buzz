# A plain Ubuntu, as a cloud VM comes: one user with passwordless sudo and
# the tools setup.sh asks for. machine/tests/linux/run.sh builds and runs it.
FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl sudo python3 procps && rm -rf /var/lib/apt/lists/*
RUN useradd -m -s /bin/bash agent && echo 'agent ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/agent && chmod 440 /etc/sudoers.d/agent
USER agent
WORKDIR /home/agent
