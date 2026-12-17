# SSH access, for editors that work over SSH. No sshd runs in the container: for each connection,
# ssh on the host starts ssh-session.sh through the container engine's exec.
RUN /opt/ampul/apt-install.sh openssh-server
COPY image/sshd.conf /etc/ssh/sshd_config.d/ampul.conf
COPY container/ssh-session.sh /opt/ampul/
